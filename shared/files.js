// Attachments: small files in KV, listed in D1. Links and files hang on a script as `att`.
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
export const TOTAL_FILE_SPACE = 950 * 1024 * 1024; // KV's limit for one value, and just under its free gigabyte

// Shown in the browser; everything else (web pages above all) only downloads, so a file can never act as the app.
const VIEWABLE_TYPES =
  /^(image\/(png|jpeg|webp|gif|avif)|application\/pdf|(video|audio)\/[a-z0-9.+-]+|text\/plain)$/;
export const FILE_ID = /^[0-9a-f]{32}$/;

// Keeps only valid links and files from what a device sent.
export function cleanAttachments(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 30).flatMap((item) => {
    if (item && typeof item.u === 'string') {
      try {
        const url = new URL(item.u);
        return /^https?:$/.test(url.protocol) && url.href.length < 2000 ? [{ u: url.href }] : [];
      } catch {
        return [];
      }
    }
    return item && FILE_ID.test(item.id)
      ? [
          {
            id: item.id,
            name: String(item.name || '').slice(0, 150),
            type: String(item.type || '').slice(0, 100),
            size: Number(item.size) || 0,
          },
        ]
      : [];
  });
}

export function headers(file) {
  const canShow = VIEWABLE_TYPES.test(file.type);
  return {
    'content-type': canShow
      ? file.type + (file.type === 'text/plain' ? '; charset=utf-8' : '')
      : 'application/octet-stream',
    'content-disposition': `${canShow ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (character) => '%' + character.charCodeAt(0).toString(16))}`,
    'x-content-type-options': 'nosniff',
    'content-length': String(file.size),
    'cache-control': 'private, no-store',
    'referrer-policy': 'no-referrer',
  };
}

// A file no script and no log entry mentions is dropped a week after it came in.
export async function deleteUnusedFiles(db, filesStore, now) {
  const { results } = await db
    .prepare(
      `SELECT id FROM files f WHERE at < ? AND NOT EXISTS (SELECT 1 FROM docs WHERE deleted = 0 AND instr(data, f.id) > 0) AND NOT EXISTS (SELECT 1 FROM versions WHERE instr(data, f.id) > 0) LIMIT 10`,
    )
    .bind(now - 7 * 864e5)
    .all();
  for (const { id } of results) {
    await filesStore.delete(id);
    await db.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
  }
}
