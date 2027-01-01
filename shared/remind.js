// Which reminders are due right now. Times are wall-clock ("YYYY-MM-DDTHH:MM") in each device's own zone.
import { getVapidKeys, sendPush } from './push.js';
const MINUTE = 6e4;
const DAY = 864e5;
const LATE_WINDOW = 60 * MINUTE; // a run that comes late still delivers, for an hour
const REMINDER_KINDS = {
  shoot: { stop: ['shot', 'live'], name: 'التصوير', now: 'صار وقت التصوير' },
  due: { stop: ['live'], name: 'نزول الريل', now: 'صار وقت نزول الريل' },
};
export const toLocalTime = (now, timeZone) =>
  Date.parse(new Date(now).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T') + 'Z');
const formatHour = (time) => {
  const date = new Date(time);
  const hours = date.getUTCHours();
  return `${hours % 12 || 12}:${String(date.getUTCMinutes()).padStart(2, '0')} ${hours < 12 ? 'ص' : 'م'}`;
};

// When to remind about one time.
export function reminderSlots(eventTime) {
  const dayStart = eventTime - (eventTime % DAY);
  const result = [
    ['eve', dayStart - 6 * 60 * MINUTE],
    ['now', eventTime],
  ]; // 6 pm the day before, and on time
  if (eventTime >= dayStart + 10 * 60 * MINUTE) result.push(['day', dayStart + 9 * 60 * MINUTE]); // 9 am, unless it starts by then
  return result;
}

// Groups what is due now, per device and slot.
export function planReminders(now, subscriptions, scripts) {
  const reminders = [];
  for (const subscription of subscriptions) {
    let localNow;
    try {
      localNow = toLocalTime(now, subscription.tz);
    } catch {
      continue;
    }
    const groups = {};
    for (const script of scripts)
      for (const [field, settings] of Object.entries(REMINDER_KINDS)) {
        const eventTime = Date.parse((script.data[field] || '') + 'Z');
        if (isNaN(eventTime) || settings.stop.includes(script.data.status)) continue;
        for (const [slot, from] of reminderSlots(eventTime))
          if (localNow >= from && localNow < from + LATE_WINDOW)
            (groups[slot] ||= []).push({
              id: script.id,
              field,
              at: eventTime,
              title: script.data.title || 'بدون عنوان',
              key: [subscription.endpoint, script.id, field, slot, script.data[field]].join('|'),
            });
      }
    for (const [slot, items] of Object.entries(groups))
      reminders.push({ sub: subscription, slot, items: items.sort((first, second) => first.at - second.at) });
  }
  return reminders;
}

// The words the person sees.
export function buildNotification({ sub: subscription, slot, items }) {
  const dayName = slot === 'eve' ? 'بكرا' : 'اليوم';
  const single = items.length === 1 && items[0];
  const baseUrl = subscription.base || '';
  const describeItem = (item) =>
    `${item.field === 'shoot' ? 'تصوير' : 'نزول'} «${item.title}» ${formatHour(item.at)}`;
  return {
    title: single
      ? slot === 'now'
        ? REMINDER_KINDS[single.field].now
        : `${dayName} موعد ${REMINDER_KINDS[single.field].name}`
      : slot === 'now'
        ? 'صار وقت مواعيدك'
        : `مواعيدك ${dayName}`,
    body: single
      ? slot === 'now'
        ? single.title
        : `«${single.title}» الساعة ${formatHour(single.at)}`
      : items.slice(0, 5).map(describeItem).join('\n') +
        (items.length > 5 ? `\nو${items.length - 5} غيرهم` : ''),
    url: single ? `${baseUrl}/script?id=${single.id}` : baseUrl || '/',
    tag:
      slot +
      ':' +
      items
        .map((item) => item.field + item.id)
        .join(',')
        .slice(0, 200),
  };
}

// One run: find, mark, send, and tidy up.
export async function sendDueReminders(db, now) {
  // A signed-out session or a removed member link gets nothing.
  const subscriptions = (
    await db
      .prepare(
        `SELECT p.endpoint, p.p256dh, p.auth, p.tz, CASE WHEN h.id IS NULL THEN '' ELSE '/t/' || h.token END AS base FROM push_subs p
    LEFT JOIN sessions s ON p.owner = 'a:' || s.hash AND s.expires > ? LEFT JOIN shares h ON p.owner = 's:' || h.id WHERE s.hash IS NOT NULL OR h.id IS NOT NULL`,
      )
      .bind(now)
      .all()
  ).results;
  if (!subscriptions.length) return 0;
  const scripts = (
    await db
      .prepare(
        `SELECT id, json_object('title', json_extract(data, '$.title'), 'status', json_extract(data, '$.status'), 'shoot', json_extract(data, '$.shoot'), 'due', json_extract(data, '$.due')) AS data
    FROM docs WHERE kind = 'scripts' AND deleted = 0 AND (json_extract(data, '$.shoot') > '' OR json_extract(data, '$.due') > '')`,
      )
      .all()
  ).results.map((row) => ({ id: row.id, data: JSON.parse(row.data) }));
  const planned = planReminders(now, subscriptions, scripts);
  if (!planned.length) return 0;
  const alreadySent = new Set(
    (
      await db
        .prepare('SELECT k FROM push_sent WHERE k IN (SELECT value FROM json_each(?))')
        .bind(JSON.stringify(planned.flatMap((group) => group.items.map((item) => item.key))))
        .all()
    ).results.map((row) => row.k),
  );
  const toSend = planned
    .map((group) => ({ ...group, items: group.items.filter((item) => !alreadySent.has(item.key)) }))
    .filter((group) => group.items.length)
    .slice(0, 30);
  if (!toSend.length) return 0;
  const vapidKeys = await getVapidKeys(db);
  const reminderKeys = (groups) =>
    JSON.stringify(groups.flatMap((group) => group.items.map((item) => item.key)));
  // Marked first, so a crash can lose a reminder but never repeats one.
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO push_sent SELECT value, ? FROM json_each(?)')
      .bind(now, reminderKeys(toSend)),
    db.prepare('DELETE FROM push_sent WHERE at < ?').bind(now - 7 * DAY),
  ]);
  const statuses = await Promise.all(
    toSend.map((group) => sendPush(vapidKeys, group.sub, buildNotification(group))),
  );
  const expired = [];
  const toRetry = [];
  statuses.forEach((status, index) => {
    if (status === 404 || status === 410) expired.push(toSend[index].sub.endpoint);
    else if (!status || status === 429 || status >= 500) toRetry.push(toSend[index]);
    else if (status >= 300) console.log('push refused', status);
  });
  if (expired.length)
    await db
      .prepare('DELETE FROM push_subs WHERE endpoint IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(expired))
      .run();
  if (toRetry.length)
    await db
      .prepare('DELETE FROM push_sent WHERE k IN (SELECT value FROM json_each(?))')
      .bind(reminderKeys(toRetry))
      .run();
  return statuses.filter((status) => status >= 200 && status < 300).length;
}
