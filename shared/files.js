// Attachments: small files in KV, listed in D1. Links and files hang on a script as `att`.
export const MAX = 25 * 1024 * 1024, ROOM = 950 * 1024 * 1024;   // KV's limit for one value, and just under its free gigabyte
// Shown in the browser; everything else (web pages above all) only downloads, so a file can never act as the app.
const SHOW = /^(image\/(png|jpeg|webp|gif|avif)|application\/pdf|(video|audio)\/[a-z0-9.+-]+|text\/plain)$/;
export const fileId = /^[0-9a-f]{32}$/;
export function cleanAtt(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 30).flatMap(a => {
    if (a && typeof a.u === 'string') { try { const u = new URL(a.u); return /^https?:$/.test(u.protocol) && u.href.length < 2000 ? [{ u: u.href }] : []; } catch { return []; } }
    return a && fileId.test(a.id) ? [{ id: a.id, name: String(a.name || '').slice(0, 150), type: String(a.type || '').slice(0, 100), size: Number(a.size) || 0 }] : [];
  });
}
export function headers(f) {
  const show = SHOW.test(f.type);
  return { 'content-type': show ? f.type + (f.type === 'text/plain' ? '; charset=utf-8' : '') : 'application/octet-stream', 'content-disposition': `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}`,
    'x-content-type-options': 'nosniff', 'content-length': String(f.size), 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };
}
// A file no script and no log entry mentions is dropped a week after it came in.
export async function sweepFiles(db, kv, now) {
  const { results } = await db.prepare(`SELECT id FROM files f WHERE at < ? AND NOT EXISTS (SELECT 1 FROM docs WHERE deleted = 0 AND instr(data, f.id) > 0) AND NOT EXISTS (SELECT 1 FROM versions WHERE instr(data, f.id) > 0) LIMIT 10`).bind(now - 7 * 864e5).all();
  for (const { id } of results) { await kv.delete(id); await db.prepare('DELETE FROM files WHERE id = ?').bind(id).run(); }
}
