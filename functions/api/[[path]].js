// The whole API: one admin account, its sessions, team links, script sync and history.
// The browser stretches the password (PBKDF2, 600k rounds) and sends only the derived key;
// the server stores a SHA-256 of that key, so a leaked database does not reveal the password.
import { LOG, sweep } from '../../shared/log.js';
import { MAX, ROOM, fileId, cleanAtt, headers as fileHeaders, sweepFiles } from '../../shared/files.js';
import { keys, send, goodSub } from '../../shared/push.js';
const YEAR = 365 * 864e5, WINDOW = 15 * 6e4;
let swept = 0;
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const fail = (code, status) => json({ error: code }, status);
const cookie = (v, age) => `sid=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const HEX = /^[0-9a-f]+$/, ID = /^[a-z0-9]{4,40}$/, KINDS = ['scripts'], HOME = 'techroute';
const isKey = k => typeof k === 'string' && k.length === 64 && HEX.test(k);
const isSalt = s => typeof s === 'string' && s.length === 32 && HEX.test(s);
const isObj = o => o && typeof o === 'object' && !Array.isArray(o);

async function newSession(db) {
  const t = rnd(32);
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires < ?').bind(Date.now()),
    db.prepare('INSERT INTO sessions VALUES (?, ?)').bind(await sha(t), Date.now() + YEAR),
  ]);
  return cookie(t, YEAR / 1000);
}
// A failed code or password counts; too many from one address, or overall, pauses sign-in.
async function blocked(db, ip) {
  const since = Date.now() - WINDOW;
  const r = await db.prepare('SELECT COUNT(*) n, COALESCE(SUM(ip = ?), 0) mine FROM tries WHERE at > ?').bind(ip, since).first();
  return r.mine >= 8 || r.n >= 200;
}
const missed = (db, ip) => db.batch([
  db.prepare('DELETE FROM tries WHERE at < ?').bind(Date.now() - WINDOW),
  db.prepare('INSERT INTO tries VALUES (?, ?)').bind(ip, Date.now()),
]);

// Every change leaves a version the admin can bring back. One person's quick run of edits to a script
// shares a version, unless the text suddenly shrinks: then the fuller one is kept.
const NEXT = '(SELECT COALESCE(MAX(seq), 0) + 1 FROM docs)';
const len = d => (d.body || '').length;
const alike = (a, b) => { const k = o => JSON.stringify(Object.entries(o).filter(([f]) => f !== 'updatedAt' && f !== 'by').sort()); return k(a) === k(b); };
async function logged(db, me, kind, id, place, data, act) {
  const now = Date.now(), v = act === 'edit' && await db.prepare('SELECT id, data, who, act, at FROM versions WHERE doc = ? ORDER BY id DESC LIMIT 1').bind(id).first();
  if (v && v.who === me.id && v.act === 'edit' && now - v.at < 3e5 && len(data) >= len(JSON.parse(v.data)) * .7) {
    return [db.prepare('UPDATE versions SET data = ?, upd = ? WHERE id = ?').bind(JSON.stringify(data), now, v.id)];
  }
  return [version(db, me, kind, id, place, data, act, now)];
}
const version = (db, me, kind, id, place, data, act, now) => db.prepare('INSERT INTO versions (kind, doc, place, data, who, name, act, at, upd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(kind, id, place, JSON.stringify(data), me.id, me.name, act, now, now);
const FIELDS = ['title', 'body', 'status', 'type', 'owner', 'due', 'shoot', 'att', 'createdAt', 'updatedAt'];
async function push(db, dev, ops, me) {
  for (const o of ops) {
    if (me.place && o.kind !== 'scripts') continue;
    const row = await db.prepare('SELECT data, seq, dev, deleted, was FROM docs WHERE kind = ? AND id = ?').bind(o.kind, o.id).first();
    const cur = row ? JSON.parse(row.data) : null, batch = [];
    if (me.place && cur && cur.place !== me.place) continue;
    if (o.op === 'delete') {
      if (row && !row.deleted) await db.batch([
        db.prepare(`UPDATE docs SET deleted = 1, dev = ?, seq = ${NEXT} WHERE kind = ? AND id = ?`).bind(dev, o.kind, o.id),
        version(db, me, o.kind, o.id, cur.place, cur, 'delete', Date.now()),
      ]);
      continue;
    }
    let sent = o.data;
    sent = Object.fromEntries(Object.entries(sent).filter(([k]) => FIELDS.includes(k))); if (o.op === 'set') sent.place = HOME; if ('att' in sent) sent.att = cleanAtt(sent.att);
    // Another device changed this text since this one last saw it: keep that version as its own script.
    if (row && !row.deleted && o.kind === 'scripts' && 'body' in sent && row.dev !== dev && row.seq > (o.base || 0) && cur.body && cur.body !== sent.body && !o.restore) {
      const copy = { ...cur, title: (cur.title || 'بدون عنوان') + ' (نسخة من جهاز تاني)' }, cid = rnd(8);
      batch.push(db.prepare(`INSERT INTO docs (kind, id, data, seq, dev) VALUES ('scripts', ?, ?, ${NEXT}, ?)`).bind(cid, JSON.stringify(copy), dev), version(db, me, 'scripts', cid, cur.place, copy, 'new', Date.now()));
    }
    if (o.op === 'update' && !row) continue;
    const next = o.op === 'update' ? { ...cur, ...sent } : sent;
    if (o.kind === 'scripts') next.by = me.name;
    const place = o.kind === 'places' ? o.id : String(next.place || ''), was = cur && o.kind === 'scripts' && cur.place !== next.place ? row.was + '|' + cur.place + '|' : row?.was || '';
    if (!row || row.deleted || !alike(cur, next)) batch.push(...await logged(db, me, o.kind, o.id, place, next, !row ? 'new' : row.deleted || o.restore ? 'restore' : 'edit'));
    batch.push(db.prepare(`INSERT INTO docs (kind, id, data, seq, dev, deleted, was) VALUES (?1, ?2, ?3, ${NEXT}, ?4, 0, ?5)
      ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, seq = excluded.seq, dev = excluded.dev, deleted = 0, was = excluded.was`).bind(o.kind, o.id, JSON.stringify(next), dev, was));
    await db.batch(batch);
  }
}
// Put every script of one company back to how it was just before a given version. This is logged too, so it can be undone.
async function rewind(db, place, before, me) {
  const old = new Map((await db.prepare(`SELECT doc, data, act FROM versions WHERE id IN (SELECT MAX(id) FROM versions WHERE place = ? AND kind = 'scripts' AND id < ? GROUP BY doc)`).bind(place, before).all()).results.map(v => [v.doc, v]));
  const cur = new Map((await db.prepare(`SELECT id, data, deleted FROM docs WHERE kind = 'scripts'`).all()).results.map(d => [d.id, { ...d, data: JSON.parse(d.data) }]));
  // Older versions may be gone: only a script known to be added since then counts as new.
  const added = new Set((await db.prepare(`SELECT doc FROM versions WHERE place = ? AND act = 'new' AND id >= ?`).bind(place, before).all()).results.map(v => v.doc));
  const batch = [], now = Date.now(); let n = 0;
  const write = (id, data, deleted, act) => { n++; batch.push(version(db, me, 'scripts', id, place, data, act, now),
    db.prepare(`UPDATE docs SET data = ?, deleted = ?, dev = 'rewind', seq = ${NEXT} WHERE kind = 'scripts' AND id = ?`).bind(JSON.stringify(data), deleted, id)); };
  for (const [id, d] of cur) {
    if (d.data.place !== place) continue;
    const v = old.get(id); if (!v && !added.has(id)) continue;
    const gone = !v || v.act === 'delete';
    if (gone) { if (!d.deleted) write(id, d.data, 1, 'delete'); continue; }
    const data = JSON.parse(v.data);
    if (d.deleted || !alike(data, d.data)) write(id, { ...data, updatedAt: now }, 0, 'restore');
  }
  for (let i = 0; i < batch.length; i += 80) await db.batch(batch.slice(i, i + 80));
  return n;
}
const ADMIN = { id: 'admin', name: 'الأدمن' };
const okOp = o => isObj(o) && KINDS.includes(o.kind) && ID.test(o.id) && (o.op === 'delete' || (['set', 'update'].includes(o.op) && isObj(o.data) && JSON.stringify(o.data).length < 400000));

export async function onRequest({ request, env, params }) {
  const db = env.DB, q = new URL(request.url).searchParams, path = (params.path || []).join('/'), m = request.method;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  try {
    if (m !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) return fail('origin', 403);
    const up = path === 'file' && m === 'POST', body = m === 'POST' && !up ? await request.json().catch(() => null) : null;
    if (m === 'POST' && !up && !isObj(body)) return fail('bad_request', 400);

    const tok = /(?:^|;\s*)sid=([0-9a-f]{64})/.exec(request.headers.get('cookie') || '')?.[1];
    const sh = tok && await sha(tok);
    // A team link opens one company and nothing else; it never carries the admin's rights.
    const st = request.headers.get('x-share') || (path === 'manifest' || (path === 'file' && m === 'GET') ? q.get('s') : null);
    const share = st && /^[a-z0-9]{20,40}$/.test(st) ? await db.prepare('SELECT * FROM shares WHERE token = ?').bind(st).first() : null;
    if (st && !share) return fail('revoked', 401);
    const signed = !st && !!sh && !!await db.prepare('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?').bind(sh, Date.now()).first();

    if (share) {
      if (path === 'manifest') {
        const url = '/t/' + st, icons = [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' })).concat({ src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' });
        return json({ id: url, start_url: url, scope: url, name: 'سكريبتات TechRoute', short_name: 'TechRoute', lang: 'ar', dir: 'rtl', display: 'standalone', background_color: '#00071D', theme_color: '#00071D', icons }, 200, { 'content-type': 'application/manifest+json' });
      }
      if (Date.now() - share.seen > 3e5) await db.prepare('UPDATE shares SET seen = ? WHERE id = ?').bind(Date.now(), share.id).run();
      if (path === 'me' && m === 'GET') return json({ team: { name: share.name, role: share.role } });
    }
    if (path === 'me' && m === 'GET') {
      const a = await db.prepare('SELECT salt FROM account').first();
      if (signed) {
        await db.prepare('UPDATE sessions SET expires = ? WHERE hash = ?').bind(Date.now() + YEAR, sh).run();
        return json({ signed, ready: true, salt: a?.salt }, 200, { 'set-cookie': cookie(tok, YEAR / 1000) });
      }
      return json({ signed, ready: !!a, salt: a?.salt });
    }
    if (path === 'setup' && m === 'POST') {
      if (await blocked(db, ip)) return fail('wait', 429);
      if (!env.SETUP_CODE || typeof body.code !== 'string' || !same(await sha(body.code), await sha(env.SETUP_CODE))) { await missed(db, ip); return fail('code', 403); }
      if (!isKey(body.key) || !isSalt(body.salt)) return fail('bad_request', 400);
      const r = await db.prepare('INSERT OR IGNORE INTO account VALUES (1, ?, ?)').bind(body.salt, await sha(body.key)).run();
      if (!r.meta.changes) return fail('done', 409);
      return json({ ok: true }, 200, { 'set-cookie': await newSession(db) });
    }
    if (path === 'login' && m === 'POST') {
      if (await blocked(db, ip)) return fail('wait', 429);
      const a = await db.prepare('SELECT hash FROM account').first();
      if (!a || !isKey(body.key) || !same(await sha(body.key), a.hash)) { await missed(db, ip); return fail('password', 403); }
      return json({ ok: true }, 200, { 'set-cookie': await newSession(db) });
    }

    if (!signed && !share) return fail('signin', 401);
    if (path === 'file' && m === 'GET') {
      const f = fileId.test(q.get('id')) && await db.prepare('SELECT * FROM files WHERE id = ?').bind(q.get('id')).first(); if (!f) return fail('missing', 404);
      const s = await env.FILES.get(f.id, 'stream'); return s ? new Response(s, { headers: fileHeaders(f) }) : fail('missing', 404);
    }
    if (up) {
      if (share && share.role !== 'edit') return fail('forbidden', 403);
      const size = Number(request.headers.get('content-length')) || 0; if (!size) return fail('bad_request', 400); if (size > MAX) return fail('big', 413);
      let name = 'ملف'; try { name = decodeURIComponent(request.headers.get('x-name') || '').replace(/[\u0000-\u001f\\/]/g, '').trim().slice(0, 150) || name; } catch {}
      if ((await db.prepare('SELECT COALESCE(SUM(size), 0) n FROM files').first()).n + size > ROOM) return fail('full', 507);
      const data = await request.arrayBuffer(); if (data.byteLength > MAX || !data.byteLength) return fail('big', 413);
      const type = /^[a-z]+\/[a-z0-9.+-]+/.exec((request.headers.get('content-type') || '').toLowerCase())?.[0].slice(0, 100) || 'application/octet-stream', f = { id: rnd(16), name, type, size: data.byteLength };
      await env.FILES.put(f.id, data); await db.prepare('INSERT INTO files VALUES (?, ?, ?, ?, ?)').bind(f.id, f.name, f.type, f.size, Date.now()).run();
      return json(f);
    }
    // Reminders on this device, for the admin or a team member.
    if (path === 'push' && m === 'GET') return json({ key: (await keys(db)).pub });
    if (path === 'push' && m === 'POST') {
      const s = body.sub, owner = share ? 's:' + share.id : 'a:' + sh;
      if (typeof body.off === 'string') { await db.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(body.off).run(); return json({ ok: true }); }
      if (!isObj(s) || !goodSub(s) || typeof body.tz !== 'string' || body.tz.length > 60) return fail('bad_request', 400);
      try { new Date().toLocaleString('sv-SE', { timeZone: body.tz }); } catch { return fail('bad_request', 400); }
      const n = await db.prepare('SELECT COUNT(*) n FROM push_subs WHERE owner = ? AND endpoint <> ?').bind(owner, s.endpoint).first(); if (n.n >= 20) return fail('many', 429);
      await db.prepare('INSERT INTO push_subs VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (endpoint) DO UPDATE SET p256dh = ?2, auth = ?3, tz = ?4, owner = ?5, at = ?6').bind(s.endpoint, s.keys.p256dh, s.keys.auth, body.tz, owner, Date.now()).run();
      if (!body.test) return json({ ok: true });
      const r = await send(await keys(db), { endpoint: s.endpoint, ...s.keys }, { title: 'التذكيرات شغالة', body: 'هيك رح يوصلك تذكير التصوير والنزول', url: share ? '/t/' + st : '/', tag: 'test' }, 600);
      return r >= 200 && r < 300 ? json({ ok: true }) : fail('push', 502);
    }
    if (share && !(path === 'sync' && m === 'POST')) return fail('forbidden', 403);

    if (path === 'logout' && m === 'POST') {
      await db.prepare('DELETE FROM sessions WHERE hash = ?').bind(sh).run();
      return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
    }
    if (path === 'password' && m === 'POST') {
      if (await blocked(db, ip)) return fail('wait', 429);
      const a = await db.prepare('SELECT hash FROM account').first();
      if (!isKey(body.old) || !same(await sha(body.old), a.hash)) { await missed(db, ip); return fail('password', 403); }
      if (!isKey(body.key) || !isSalt(body.salt)) return fail('bad_request', 400);
      await db.batch([db.prepare('UPDATE account SET salt = ?, hash = ?').bind(body.salt, await sha(body.key)), db.prepare('DELETE FROM sessions WHERE hash <> ?').bind(sh)]);
      return json({ ok: true });
    }
    if (path === 'sync' && m === 'POST') {
      if (Date.now() - swept > 6e5) { swept = Date.now(); await sweep(db, swept).catch(e => console.error('sweep', e?.message)); await sweepFiles(db, env.FILES, swept).catch(e => console.error('files', e?.message)); }
      const ops = body.ops || [], since = Number(body.since) || 0, dev = String(body.dev || '').slice(0, 40);
      if (!Array.isArray(ops) || ops.length > 100 || !ops.every(okOp)) return fail('bad_request', 400);
      if (!share || share.role === 'edit') await push(db, dev, ops, share ? { id: share.id, name: share.name, place: share.place } : ADMIN);
      const top = (await db.prepare('SELECT COALESCE(MAX(seq), 0) n FROM docs').first()).n;
      // A team also hears about scripts that left its company, as removals.
      const { results } = share
        ? await db.prepare(`SELECT kind, id, data, seq, deleted OR (kind = 'scripts' AND json_extract(data, '$.place') <> ?3) AS deleted FROM docs WHERE seq > ?1 AND seq <= ?2
            AND ((kind = 'places' AND id = ?3) OR (kind = 'scripts' AND (json_extract(data, '$.place') = ?3 OR instr(was, '|' || ?3 || '|') > 0))) ORDER BY seq LIMIT 300`).bind(since, top, share.place).all()
        : await db.prepare('SELECT kind, id, data, seq, deleted FROM docs WHERE seq > ? AND seq <= ? ORDER BY seq LIMIT 300').bind(since, top).all();
      const more = results.length === 300;
      return json({
        docs: results.map(r => ({ kind: r.kind, id: r.id, seq: r.seq, data: r.deleted ? null : JSON.parse(r.data) })),
        seq: more ? results[results.length - 1].seq : Math.max(top, since), more, team: share ? { name: share.name, role: share.role } : undefined,
      });
    }
    if (path === 'shares' && m === 'GET') {
      const { results } = await db.prepare('SELECT id, token, name, role, seen FROM shares WHERE place = ? ORDER BY created').bind(HOME).all();
      return json({ shares: results });
    }
    if (path === 'share' && m === 'POST') {
      const name = String(body.name || '').trim().slice(0, 40);
      if (!name || !['edit', 'view'].includes(body.role)) return fail('bad_request', 400);
      const s = { id: rnd(6), token: rnd(14), name, role: body.role, seen: 0 };
      await db.prepare('INSERT INTO shares (id, token, place, name, role, created) VALUES (?, ?, ?, ?, ?, ?)').bind(s.id, s.token, HOME, name, s.role, Date.now()).run();
      return json(s);
    }
    if (path === 'role' && m === 'POST') {
      if (!['edit', 'view'].includes(body.role)) return fail('bad_request', 400);
      const r = await db.prepare('UPDATE shares SET role = ? WHERE id = ?').bind(body.role, String(body.id)).run();
      return r.meta.changes ? json({ ok: true }) : fail('missing', 404);
    }
    if (path === 'unshare' && m === 'POST') {
      await db.prepare('DELETE FROM shares WHERE id = ?').bind(String(body.id)).run();
      return json({ ok: true });
    }
    if (path === 'history' && m === 'GET') {
      const doc = q.get('doc'), { results } = await db.prepare(`SELECT id, kind, doc, name, who, act, upd AS at, json_extract(data, '$.title') title, json_extract(data, '$.name') pname, substr(json_extract(data, '$.body'), 1, 140) body
        FROM versions WHERE ${doc ? 'doc' : 'place'} = ? AND id < ? AND upd > ? ORDER BY id DESC LIMIT 60`).bind(doc || HOME, Number(q.get('before')) || 1e15, Date.now() - LOG).all();
      return json({ versions: results });
    }
    if (path === 'version' && m === 'GET') {
      const v = await db.prepare('SELECT * FROM versions WHERE id = ? AND upd > ?').bind(Number(q.get('id')) || 0, Date.now() - LOG).first();
      if (!v) return fail('missing', 404);
      const p = await db.prepare('SELECT data FROM versions WHERE doc = ? AND id < ? ORDER BY id DESC LIMIT 1').bind(v.doc, v.id).first();
      return json({ ...v, data: JSON.parse(v.data), prev: p ? JSON.parse(p.data) : null });
    }
    if (path === 'rewind' && m === 'POST') {
      if (!(body.before > 0)) return fail('bad_request', 400);
      return json({ changed: await rewind(db, HOME, body.before, ADMIN) });
    }
    return fail('missing', 404);
  } catch (e) {
    console.error(path, e?.message);
    return fail('server', 500);
  }
}
