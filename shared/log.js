// The log keeps 24 hours; older entries are removed for good. Scripts themselves are never touched.
export const LOG_LIFETIME = 864e5;
export const deleteOldLog = (db, now) =>
  db
    .prepare('DELETE FROM versions WHERE upd <= ?')
    .bind(now - LOG_LIFETIME)
    .run();
