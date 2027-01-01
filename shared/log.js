// The log keeps 24 hours; older entries are removed for good. Scripts themselves are never touched.
export const LOG = 864e5;
export const sweep = (db, now) => db.prepare('DELETE FROM versions WHERE upd <= ?').bind(now - LOG).run();
