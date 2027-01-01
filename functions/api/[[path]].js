// The whole API: one admin account, its sessions, team links, script sync and history.
// The browser stretches the password (PBKDF2, 600k rounds) and sends only the derived key;
// the server stores a SHA-256 of that key, so a leaked database does not reveal the password.
import { LOG_LIFETIME, deleteOldLog } from '../../shared/log.js';
import {
  MAX_FILE_SIZE,
  TOTAL_FILE_SPACE,
  FILE_ID,
  cleanAttachments,
  headers as fileHeaders,
  deleteUnusedFiles,
} from '../../shared/files.js';
import { getVapidKeys, sendPush, isValidSubscription } from '../../shared/push.js';
const YEAR = 365 * 864e5;
const TRIES_WINDOW = 15 * 6e4;
let lastSweepAt = 0;
const encoder = new TextEncoder();
const toHex = (buffer) =>
  [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

// Compares without stopping early, so timing gives nothing away.
const safeEqual = (left, right) => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++)
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
};
const randomHex = (byteCount) => toHex(crypto.getRandomValues(new Uint8Array(byteCount)));
const jsonResponse = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
const errorResponse = (code, status) => jsonResponse({ error: code }, status);
const sessionCookie = (sessionToken, maxAge) =>
  `sid=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
const HEX_TEXT = /^[0-9a-f]+$/;
const SCRIPT_ID = /^[a-z0-9]{4,40}$/;
const KINDS = ['scripts'];
const HOME_PLACE = 'techroute';
const isKey = (value) => typeof value === 'string' && value.length === 64 && HEX_TEXT.test(value);
const isSalt = (value) => typeof value === 'string' && value.length === 32 && HEX_TEXT.test(value);
const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

async function newSession(db) {
  const token = randomHex(32);
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires < ?').bind(Date.now()),
    db.prepare('INSERT INTO sessions VALUES (?, ?)').bind(await sha256(token), Date.now() + YEAR),
  ]);
  return sessionCookie(token, YEAR / 1000);
}

// A failed code or password counts; too many from one address, or overall, pauses sign-in.
async function isBlocked(db, ip) {
  const since = Date.now() - TRIES_WINDOW;
  const tries = await db
    .prepare('SELECT COUNT(*) n, COALESCE(SUM(ip = ?), 0) mine FROM tries WHERE at > ?')
    .bind(ip, since)
    .first();
  return tries.mine >= 8 || tries.n >= 200;
}
const recordFailedTry = (db, ip) =>
  db.batch([
    db.prepare('DELETE FROM tries WHERE at < ?').bind(Date.now() - TRIES_WINDOW),
    db.prepare('INSERT INTO tries VALUES (?, ?)').bind(ip, Date.now()),
  ]);

// Every change leaves a version the admin can bring back. One person's quick run of edits to a script
// shares a version, unless the text suddenly shrinks: then the fuller one is kept.
const NEXT_SEQ = '(SELECT COALESCE(MAX(seq), 0) + 1 FROM docs)';
const bodyLength = (script) => (script.body || '').length;
const isSameScript = (first, second) => {
  const comparable = (script) =>
    JSON.stringify(
      Object.entries(script)
        .filter(([field]) => field !== 'updatedAt' && field !== 'by')
        .sort(),
    );
  return comparable(first) === comparable(second);
};

async function versionStatements(db, person, kind, id, place, data, action) {
  const now = Date.now();
  const lastVersion =
    action === 'edit' &&
    (await db
      .prepare('SELECT id, data, who, act, at FROM versions WHERE doc = ? ORDER BY id DESC LIMIT 1')
      .bind(id)
      .first());
  if (
    lastVersion &&
    lastVersion.who === person.id &&
    lastVersion.act === 'edit' &&
    now - lastVersion.at < 3e5 &&
    bodyLength(data) >= bodyLength(JSON.parse(lastVersion.data)) * 0.7
  ) {
    return [
      db
        .prepare('UPDATE versions SET data = ?, upd = ? WHERE id = ?')
        .bind(JSON.stringify(data), now, lastVersion.id),
    ];
  }
  return [addVersion(db, person, kind, id, place, data, action, now)];
}
const addVersion = (db, person, kind, id, place, data, action, now) =>
  db
    .prepare(
      'INSERT INTO versions (kind, doc, place, data, who, name, act, at, upd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(kind, id, place, JSON.stringify(data), person.id, person.name, action, now, now);
const FIELDS = ['title', 'body', 'status', 'type', 'owner', 'due', 'shoot', 'att', 'createdAt', 'updatedAt'];

// Applies a device's changes one by one, as the admin or a team member.
async function applyChanges(db, deviceId, changes, person) {
  for (const change of changes) {
    if (person.place && change.kind !== 'scripts') continue;
    const row = await db
      .prepare('SELECT data, seq, dev, deleted, was FROM docs WHERE kind = ? AND id = ?')
      .bind(change.kind, change.id)
      .first();
    const current = row ? JSON.parse(row.data) : null;
    const batch = [];
    if (person.place && current && current.place !== person.place) continue;
    if (change.op === 'delete') {
      if (row && !row.deleted)
        await db.batch([
          db
            .prepare(`UPDATE docs SET deleted = 1, dev = ?, seq = ${NEXT_SEQ} WHERE kind = ? AND id = ?`)
            .bind(deviceId, change.kind, change.id),
          addVersion(db, person, change.kind, change.id, current.place, current, 'delete', Date.now()),
        ]);
      continue;
    }
    let sentData = change.data;
    sentData = Object.fromEntries(Object.entries(sentData).filter(([field]) => FIELDS.includes(field)));
    if (change.op === 'set') sentData.place = HOME_PLACE;
    if ('att' in sentData) sentData.att = cleanAttachments(sentData.att);
    // Another device changed this text since this one last saw it: keep that version as its own script.
    if (
      row &&
      !row.deleted &&
      change.kind === 'scripts' &&
      'body' in sentData &&
      row.dev !== deviceId &&
      row.seq > (change.base || 0) &&
      current.body &&
      current.body !== sentData.body &&
      !change.restore
    ) {
      const conflictCopy = { ...current, title: (current.title || 'بدون عنوان') + ' (نسخة من جهاز تاني)' };
      const copyId = randomHex(8);
      batch.push(
        db
          .prepare(`INSERT INTO docs (kind, id, data, seq, dev) VALUES ('scripts', ?, ?, ${NEXT_SEQ}, ?)`)
          .bind(copyId, JSON.stringify(conflictCopy), deviceId),
        addVersion(db, person, 'scripts', copyId, current.place, conflictCopy, 'new', Date.now()),
      );
    }
    if (change.op === 'update' && !row) continue;
    const nextData = change.op === 'update' ? { ...current, ...sentData } : sentData;
    if (change.kind === 'scripts') nextData.by = person.name;
    const place = change.kind === 'places' ? change.id : String(nextData.place || '');
    const previousPlaces =
      current && change.kind === 'scripts' && current.place !== nextData.place
        ? row.was + '|' + current.place + '|'
        : row?.was || '';
    if (!row || row.deleted || !isSameScript(current, nextData))
      batch.push(
        ...(await versionStatements(
          db,
          person,
          change.kind,
          change.id,
          place,
          nextData,
          !row ? 'new' : row.deleted || change.restore ? 'restore' : 'edit',
        )),
      );
    batch.push(
      db
        .prepare(
          `INSERT INTO docs (kind, id, data, seq, dev, deleted, was) VALUES (?1, ?2, ?3, ${NEXT_SEQ}, ?4, 0, ?5)
      ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, seq = excluded.seq, dev = excluded.dev, deleted = 0, was = excluded.was`,
        )
        .bind(change.kind, change.id, JSON.stringify(nextData), deviceId, previousPlaces),
    );
    await db.batch(batch);
  }
}

// Put every script of one company back to how it was just before a given version. This is logged too, so it can be undone.
async function rewind(db, place, before, person) {
  const oldVersions = new Map(
    (
      await db
        .prepare(
          `SELECT doc, data, act FROM versions WHERE id IN (SELECT MAX(id) FROM versions WHERE place = ? AND kind = 'scripts' AND id < ? GROUP BY doc)`,
        )
        .bind(place, before)
        .all()
    ).results.map((entry) => [entry.doc, entry]),
  );
  const currentDocs = new Map(
    (await db.prepare(`SELECT id, data, deleted FROM docs WHERE kind = 'scripts'`).all()).results.map(
      (doc) => [doc.id, { ...doc, data: JSON.parse(doc.data) }],
    ),
  );
  // Older versions may be gone: only a script known to be added since then counts as new.
  const addedIds = new Set(
    (
      await db
        .prepare(`SELECT doc FROM versions WHERE place = ? AND act = 'new' AND id >= ?`)
        .bind(place, before)
        .all()
    ).results.map((entry) => entry.doc),
  );
  const batch = [];
  const now = Date.now();
  let changedCount = 0;
  const writeDoc = (id, data, deleted, action) => {
    changedCount++;
    batch.push(
      addVersion(db, person, 'scripts', id, place, data, action, now),
      db
        .prepare(
          `UPDATE docs SET data = ?, deleted = ?, dev = 'rewind', seq = ${NEXT_SEQ} WHERE kind = 'scripts' AND id = ?`,
        )
        .bind(JSON.stringify(data), deleted, id),
    );
  };
  for (const [id, currentDoc] of currentDocs) {
    if (currentDoc.data.place !== place) continue;
    const oldVersion = oldVersions.get(id);
    if (!oldVersion && !addedIds.has(id)) continue;
    const wasMissing = !oldVersion || oldVersion.act === 'delete';
    if (wasMissing) {
      if (!currentDoc.deleted) writeDoc(id, currentDoc.data, 1, 'delete');
      continue;
    }
    const data = JSON.parse(oldVersion.data);
    if (currentDoc.deleted || !isSameScript(data, currentDoc.data))
      writeDoc(id, { ...data, updatedAt: now }, 0, 'restore');
  }
  for (let start = 0; start < batch.length; start += 80) await db.batch(batch.slice(start, start + 80));
  return changedCount;
}
const ADMIN = { id: 'admin', name: 'الأدمن' };
const isValidChange = (change) =>
  isObject(change) &&
  KINDS.includes(change.kind) &&
  SCRIPT_ID.test(change.id) &&
  (change.op === 'delete' ||
    (['set', 'update'].includes(change.op) &&
      isObject(change.data) &&
      JSON.stringify(change.data).length < 400000));

// Every request to /api/… arrives here.
export async function onRequest({ request, env, params }) {
  const db = env.DB;
  const query = new URL(request.url).searchParams;
  const path = (params.path || []).join('/');
  const method = request.method;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  try {
    if (method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin)
      return errorResponse('origin', 403);
    const isUpload = path === 'file' && method === 'POST';
    const body = method === 'POST' && !isUpload ? await request.json().catch(() => null) : null;
    if (method === 'POST' && !isUpload && !isObject(body)) return errorResponse('bad_request', 400);

    const sessionToken = /(?:^|;\s*)sid=([0-9a-f]{64})/.exec(request.headers.get('cookie') || '')?.[1];
    const sessionHash = sessionToken && (await sha256(sessionToken));
    // A team link opens one company and nothing else; it never carries the admin's rights.
    const shareToken =
      request.headers.get('x-share') ||
      (path === 'manifest' || (path === 'file' && method === 'GET') ? query.get('s') : null);
    const share =
      shareToken && /^[a-z0-9]{20,40}$/.test(shareToken)
        ? await db.prepare('SELECT * FROM shares WHERE token = ?').bind(shareToken).first()
        : null;
    if (shareToken && !share) return errorResponse('revoked', 401);
    const isSignedIn =
      !shareToken &&
      !!sessionHash &&
      !!(await db
        .prepare('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?')
        .bind(sessionHash, Date.now())
        .first());

    if (share) {
      if (path === 'manifest') {
        const url = '/t/' + shareToken;
        const icons = [192, 512]
          .map((size) => ({
            src: `/icon-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
            purpose: 'any',
          }))
          .concat({ src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' });
        return jsonResponse(
          {
            id: url,
            start_url: url,
            scope: url,
            name: 'سكريبتات TechRoute',
            short_name: 'TechRoute',
            lang: 'ar',
            dir: 'rtl',
            display: 'standalone',
            background_color: '#00071D',
            theme_color: '#00071D',
            icons,
          },
          200,
          { 'content-type': 'application/manifest+json' },
        );
      }
      if (Date.now() - share.seen > 3e5)
        await db.prepare('UPDATE shares SET seen = ? WHERE id = ?').bind(Date.now(), share.id).run();
      if (path === 'me' && method === 'GET')
        return jsonResponse({ team: { name: share.name, role: share.role } });
    }
    if (path === 'me' && method === 'GET') {
      const account = await db.prepare('SELECT salt FROM account').first();
      if (isSignedIn) {
        await db
          .prepare('UPDATE sessions SET expires = ? WHERE hash = ?')
          .bind(Date.now() + YEAR, sessionHash)
          .run();
        return jsonResponse({ signed: isSignedIn, ready: true, salt: account?.salt }, 200, {
          'set-cookie': sessionCookie(sessionToken, YEAR / 1000),
        });
      }
      return jsonResponse({ signed: isSignedIn, ready: !!account, salt: account?.salt });
    }
    if (path === 'setup' && method === 'POST') {
      if (await isBlocked(db, ip)) return errorResponse('wait', 429);
      if (
        !env.SETUP_CODE ||
        typeof body.code !== 'string' ||
        !safeEqual(await sha256(body.code), await sha256(env.SETUP_CODE))
      ) {
        await recordFailedTry(db, ip);
        return errorResponse('code', 403);
      }
      if (!isKey(body.key) || !isSalt(body.salt)) return errorResponse('bad_request', 400);
      const result = await db
        .prepare('INSERT OR IGNORE INTO account VALUES (1, ?, ?)')
        .bind(body.salt, await sha256(body.key))
        .run();
      if (!result.meta.changes) return errorResponse('done', 409);
      return jsonResponse({ ok: true }, 200, { 'set-cookie': await newSession(db) });
    }
    if (path === 'login' && method === 'POST') {
      if (await isBlocked(db, ip)) return errorResponse('wait', 429);
      const account = await db.prepare('SELECT hash FROM account').first();
      if (!account || !isKey(body.key) || !safeEqual(await sha256(body.key), account.hash)) {
        await recordFailedTry(db, ip);
        return errorResponse('password', 403);
      }
      return jsonResponse({ ok: true }, 200, { 'set-cookie': await newSession(db) });
    }

    if (!isSignedIn && !share) return errorResponse('signin', 401);
    if (path === 'file' && method === 'GET') {
      const file =
        FILE_ID.test(query.get('id')) &&
        (await db.prepare('SELECT * FROM files WHERE id = ?').bind(query.get('id')).first());
      if (!file) return errorResponse('missing', 404);
      const stream = await env.FILES.get(file.id, 'stream');
      return stream ? new Response(stream, { headers: fileHeaders(file) }) : errorResponse('missing', 404);
    }
    if (isUpload) {
      if (share && share.role !== 'edit') return errorResponse('forbidden', 403);
      const size = Number(request.headers.get('content-length')) || 0;
      if (!size) return errorResponse('bad_request', 400);
      if (size > MAX_FILE_SIZE) return errorResponse('big', 413);
      let name = 'ملف';
      try {
        name =
          decodeURIComponent(request.headers.get('x-name') || '')
            .replace(/[\u0000-\u001f\\/]/g, '')
            .trim()
            .slice(0, 150) || name;
      } catch {}
      if (
        (await db.prepare('SELECT COALESCE(SUM(size), 0) n FROM files').first()).n + size >
        TOTAL_FILE_SPACE
      )
        return errorResponse('full', 507);
      const fileBytes = await request.arrayBuffer();
      if (fileBytes.byteLength > MAX_FILE_SIZE || !fileBytes.byteLength) return errorResponse('big', 413);
      const type =
        /^[a-z]+\/[a-z0-9.+-]+/
          .exec((request.headers.get('content-type') || '').toLowerCase())?.[0]
          .slice(0, 100) || 'application/octet-stream';
      const file = { id: randomHex(16), name, type, size: fileBytes.byteLength };
      await env.FILES.put(file.id, fileBytes);
      await db
        .prepare('INSERT INTO files VALUES (?, ?, ?, ?, ?)')
        .bind(file.id, file.name, file.type, file.size, Date.now())
        .run();
      return jsonResponse(file);
    }
    // Reminders on this device, for the admin or a team member.
    if (path === 'push' && method === 'GET') return jsonResponse({ key: (await getVapidKeys(db)).pub });
    if (path === 'push' && method === 'POST') {
      const subscription = body.sub;
      const owner = share ? 's:' + share.id : 'a:' + sessionHash;
      if (typeof body.off === 'string') {
        await db.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(body.off).run();
        return jsonResponse({ ok: true });
      }
      if (
        !isObject(subscription) ||
        !isValidSubscription(subscription) ||
        typeof body.tz !== 'string' ||
        body.tz.length > 60
      )
        return errorResponse('bad_request', 400);
      try {
        new Date().toLocaleString('sv-SE', { timeZone: body.tz });
      } catch {
        return errorResponse('bad_request', 400);
      }
      const existing = await db
        .prepare('SELECT COUNT(*) n FROM push_subs WHERE owner = ? AND endpoint <> ?')
        .bind(owner, subscription.endpoint)
        .first();
      if (existing.n >= 20) return errorResponse('many', 429);
      await db
        .prepare(
          'INSERT INTO push_subs VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (endpoint) DO UPDATE SET p256dh = ?2, auth = ?3, tz = ?4, owner = ?5, at = ?6',
        )
        .bind(
          subscription.endpoint,
          subscription.keys.p256dh,
          subscription.keys.auth,
          body.tz,
          owner,
          Date.now(),
        )
        .run();
      if (!body.test) return jsonResponse({ ok: true });
      const pushStatus = await sendPush(
        await getVapidKeys(db),
        { endpoint: subscription.endpoint, ...subscription.keys },
        {
          title: 'التذكيرات شغالة',
          body: 'هيك رح يوصلك تذكير التصوير والنزول',
          url: share ? '/t/' + shareToken : '/',
          tag: 'test',
        },
        600,
      );
      return pushStatus >= 200 && pushStatus < 300 ? jsonResponse({ ok: true }) : errorResponse('push', 502);
    }
    if (share && !(path === 'sync' && method === 'POST')) return errorResponse('forbidden', 403);

    if (path === 'logout' && method === 'POST') {
      await db.prepare('DELETE FROM sessions WHERE hash = ?').bind(sessionHash).run();
      return jsonResponse({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
    }
    if (path === 'password' && method === 'POST') {
      if (await isBlocked(db, ip)) return errorResponse('wait', 429);
      const account = await db.prepare('SELECT hash FROM account').first();
      if (!isKey(body.old) || !safeEqual(await sha256(body.old), account.hash)) {
        await recordFailedTry(db, ip);
        return errorResponse('password', 403);
      }
      if (!isKey(body.key) || !isSalt(body.salt)) return errorResponse('bad_request', 400);
      await db.batch([
        db.prepare('UPDATE account SET salt = ?, hash = ?').bind(body.salt, await sha256(body.key)),
        db.prepare('DELETE FROM sessions WHERE hash <> ?').bind(sessionHash),
      ]);
      return jsonResponse({ ok: true });
    }
    if (path === 'sync' && method === 'POST') {
      if (Date.now() - lastSweepAt > 6e5) {
        lastSweepAt = Date.now();
        await deleteOldLog(db, lastSweepAt).catch((error) => console.error('sweep', error?.message));
        await deleteUnusedFiles(db, env.FILES, lastSweepAt).catch((error) =>
          console.error('files', error?.message),
        );
      }
      const changes = body.ops || [];
      const since = Number(body.since) || 0;
      const deviceId = String(body.dev || '').slice(0, 40);
      if (!Array.isArray(changes) || changes.length > 100 || !changes.every(isValidChange))
        return errorResponse('bad_request', 400);
      if (!share || share.role === 'edit')
        await applyChanges(
          db,
          deviceId,
          changes,
          share ? { id: share.id, name: share.name, place: share.place } : ADMIN,
        );
      const latestSeq = (await db.prepare('SELECT COALESCE(MAX(seq), 0) n FROM docs').first()).n;
      // A team also hears about scripts that left its company, as removals.
      const { results } = share
        ? await db
            .prepare(
              `SELECT kind, id, data, seq, deleted OR (kind = 'scripts' AND json_extract(data, '$.place') <> ?3) AS deleted FROM docs WHERE seq > ?1 AND seq <= ?2
            AND ((kind = 'places' AND id = ?3) OR (kind = 'scripts' AND (json_extract(data, '$.place') = ?3 OR instr(was, '|' || ?3 || '|') > 0))) ORDER BY seq LIMIT 300`,
            )
            .bind(since, latestSeq, share.place)
            .all()
        : await db
            .prepare(
              'SELECT kind, id, data, seq, deleted FROM docs WHERE seq > ? AND seq <= ? ORDER BY seq LIMIT 300',
            )
            .bind(since, latestSeq)
            .all();
      const hasMore = results.length === 300;
      return jsonResponse({
        docs: results.map((row) => ({
          kind: row.kind,
          id: row.id,
          seq: row.seq,
          data: row.deleted ? null : JSON.parse(row.data),
        })),
        seq: hasMore ? results[results.length - 1].seq : Math.max(latestSeq, since),
        more: hasMore,
        team: share ? { name: share.name, role: share.role } : undefined,
      });
    }
    if (path === 'shares' && method === 'GET') {
      const { results } = await db
        .prepare('SELECT id, token, name, role, seen FROM shares WHERE place = ? ORDER BY created')
        .bind(HOME_PLACE)
        .all();
      return jsonResponse({ shares: results });
    }
    if (path === 'share' && method === 'POST') {
      const name = String(body.name || '')
        .trim()
        .slice(0, 40);
      if (!name || !['edit', 'view'].includes(body.role)) return errorResponse('bad_request', 400);
      const newShare = { id: randomHex(6), token: randomHex(14), name, role: body.role, seen: 0 };
      await db
        .prepare('INSERT INTO shares (id, token, place, name, role, created) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(newShare.id, newShare.token, HOME_PLACE, name, newShare.role, Date.now())
        .run();
      return jsonResponse(newShare);
    }
    if (path === 'role' && method === 'POST') {
      if (!['edit', 'view'].includes(body.role)) return errorResponse('bad_request', 400);
      const result = await db
        .prepare('UPDATE shares SET role = ? WHERE id = ?')
        .bind(body.role, String(body.id))
        .run();
      return result.meta.changes ? jsonResponse({ ok: true }) : errorResponse('missing', 404);
    }
    if (path === 'unshare' && method === 'POST') {
      await db.prepare('DELETE FROM shares WHERE id = ?').bind(String(body.id)).run();
      return jsonResponse({ ok: true });
    }
    if (path === 'history' && method === 'GET') {
      const docId = query.get('doc');
      const { results } = await db
        .prepare(
          `SELECT id, kind, doc, name, who, act, upd AS at, json_extract(data, '$.title') title, json_extract(data, '$.name') pname, substr(json_extract(data, '$.body'), 1, 140) body
        FROM versions WHERE ${docId ? 'doc' : 'place'} = ? AND id < ? AND upd > ? ORDER BY id DESC LIMIT 60`,
        )
        .bind(docId || HOME_PLACE, Number(query.get('before')) || 1e15, Date.now() - LOG_LIFETIME)
        .all();
      return jsonResponse({ versions: results });
    }
    if (path === 'version' && method === 'GET') {
      const entry = await db
        .prepare('SELECT * FROM versions WHERE id = ? AND upd > ?')
        .bind(Number(query.get('id')) || 0, Date.now() - LOG_LIFETIME)
        .first();
      if (!entry) return errorResponse('missing', 404);
      const previous = await db
        .prepare('SELECT data FROM versions WHERE doc = ? AND id < ? ORDER BY id DESC LIMIT 1')
        .bind(entry.doc, entry.id)
        .first();
      return jsonResponse({
        ...entry,
        data: JSON.parse(entry.data),
        prev: previous ? JSON.parse(previous.data) : null,
      });
    }
    if (path === 'rewind' && method === 'POST') {
      if (!(body.before > 0)) return errorResponse('bad_request', 400);
      return jsonResponse({ changed: await rewind(db, HOME_PLACE, body.before, ADMIN) });
    }
    return errorResponse('missing', 404);
  } catch (error) {
    console.error(path, error?.message);
    return errorResponse('server', 500);
  }
}
