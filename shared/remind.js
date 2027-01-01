// Which reminders are due right now. Times are wall-clock ("YYYY-MM-DDTHH:MM") in each device's own zone.
import { keys, send } from './push.js';
const MIN = 6e4, DAY = 864e5, LATE = 60 * MIN;   // a run that comes late still delivers, for an hour
const KIND = { shoot: { stop: ['shot', 'live'], a: 'التصوير', now: 'صار وقت التصوير' }, due: { stop: ['live'], a: 'نزول الريل', now: 'صار وقت نزول الريل' } };
export const wall = (now, tz) => Date.parse(new Date(now).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T') + 'Z');
const hour = t => { const d = new Date(t), h = d.getUTCHours(); return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
export function slots(at) {
  const day = at - at % DAY, o = [['eve', day - 6 * 60 * MIN], ['now', at]];       // 6 pm the day before, and on time
  if (at >= day + 10 * 60 * MIN) o.push(['day', day + 9 * 60 * MIN]);               // 9 am, unless it starts by then
  return o;
}
export function plan(now, subs, docs) {
  const out = [];
  for (const s of subs) {
    let t; try { t = wall(now, s.tz); } catch { continue; }
    const groups = {};
    for (const d of docs) for (const [k, K] of Object.entries(KIND)) {
      const at = Date.parse((d.data[k] || '') + 'Z'); if (isNaN(at) || K.stop.includes(d.data.status)) continue;
      for (const [slot, from] of slots(at)) if (t >= from && t < from + LATE) (groups[slot] ||= []).push({ id: d.id, k, at, title: d.data.title || 'بدون عنوان', key: [s.endpoint, d.id, k, slot, d.data[k]].join('|') });
    }
    for (const [slot, items] of Object.entries(groups)) out.push({ sub: s, slot, items: items.sort((a, b) => a.at - b.at) });
  }
  return out;
}
export function note({ sub, slot, items }) {
  const day = slot === 'eve' ? 'بكرا' : 'اليوم', one = items.length === 1 && items[0], base = sub.base || '';
  const line = i => `${i.k === 'shoot' ? 'تصوير' : 'نزول'} «${i.title}» ${hour(i.at)}`;
  return {
    title: one ? (slot === 'now' ? KIND[one.k].now : `${day} موعد ${KIND[one.k].a}`) : slot === 'now' ? 'صار وقت مواعيدك' : `مواعيدك ${day}`,
    body: one ? (slot === 'now' ? one.title : `«${one.title}» الساعة ${hour(one.at)}`) : items.slice(0, 5).map(line).join('\n') + (items.length > 5 ? `\nو${items.length - 5} غيرهم` : ''),
    url: one ? `${base}/script?id=${one.id}` : base || '/', tag: slot + ':' + items.map(i => i.k + i.id).join(',').slice(0, 200),
  };
}
export async function run(db, now) {
  // A signed-out session or a removed member link gets nothing.
  const subs = (await db.prepare(`SELECT p.endpoint, p.p256dh, p.auth, p.tz, CASE WHEN h.id IS NULL THEN '' ELSE '/t/' || h.token END AS base FROM push_subs p
    LEFT JOIN sessions s ON p.owner = 'a:' || s.hash AND s.expires > ? LEFT JOIN shares h ON p.owner = 's:' || h.id WHERE s.hash IS NOT NULL OR h.id IS NOT NULL`).bind(now).all()).results;
  if (!subs.length) return 0;
  const docs = (await db.prepare(`SELECT id, json_object('title', json_extract(data, '$.title'), 'status', json_extract(data, '$.status'), 'shoot', json_extract(data, '$.shoot'), 'due', json_extract(data, '$.due')) AS data
    FROM docs WHERE kind = 'scripts' AND deleted = 0 AND (json_extract(data, '$.shoot') > '' OR json_extract(data, '$.due') > '')`).all()).results.map(d => ({ id: d.id, data: JSON.parse(d.data) }));
  const all = plan(now, subs, docs); if (!all.length) return 0;
  const had = new Set((await db.prepare('SELECT k FROM push_sent WHERE k IN (SELECT value FROM json_each(?))').bind(JSON.stringify(all.flatMap(g => g.items.map(i => i.key)))).all()).results.map(r => r.k));
  const go = all.map(g => ({ ...g, items: g.items.filter(i => !had.has(i.key)) })).filter(g => g.items.length).slice(0, 30); if (!go.length) return 0;
  const k = await keys(db), list = g => JSON.stringify(g.flatMap(x => x.items.map(i => i.key)));
  // Marked first, so a crash can lose a reminder but never repeats one.
  await db.batch([db.prepare('INSERT OR IGNORE INTO push_sent SELECT value, ? FROM json_each(?)').bind(now, list(go)), db.prepare('DELETE FROM push_sent WHERE at < ?').bind(now - 7 * DAY)]);
  const res = await Promise.all(go.map(g => send(k, g.sub, note(g)))), gone = [], again = [];
  res.forEach((s, i) => { if (s === 404 || s === 410) gone.push(go[i].sub.endpoint); else if (!s || s === 429 || s >= 500) again.push(go[i]); else if (s >= 300) console.log('push refused', s); });
  if (gone.length) await db.prepare('DELETE FROM push_subs WHERE endpoint IN (SELECT value FROM json_each(?))').bind(JSON.stringify(gone)).run();
  if (again.length) await db.prepare('DELETE FROM push_sent WHERE k IN (SELECT value FROM json_each(?))').bind(list(again)).run();
  return res.filter(s => s >= 200 && s < 300).length;
}
