const Database = require('better-sqlite3');
function open(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  return {
    async exec(sql) { db.exec(sql); },
    async all(sql, p) { return db.prepare(sql).all(p || []); },
    async run(sql, p) { db.prepare(sql).run(p || []); },
    close() { db.close(); }
  };
}
module.exports = { open };
