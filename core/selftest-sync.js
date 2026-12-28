// PM_STEP9: два устройства, подставное облако, проверка правил слияния
const fs = require('fs'); const path = require('path'); const os = require('os'); const zlib = require('zlib');
const crypto = require('crypto'); const assert = require('assert');
const Database = require('better-sqlite3');
const S = require('./basa-sync');

function store() {
  const files = new Map();
  const etag = (b) => crypto.createHash('md5').update(b).digest('hex');
  return {
    files,
    async mkdir() {},
    async head(p) { return files.has(p) ? { etag: etag(files.get(p)), size: files.get(p).length } : null; },
    async getText(p) { return files.has(p) ? files.get(p).toString('utf8') : ''; },
    async getBinary(p) { if (!files.has(p)) throw new Error('404 ' + p); return files.get(p); },
    async putBinary(p, buf, ifMatch) {
      if (ifMatch && files.has(p) && etag(files.get(p)) !== ifMatch) { const e = new Error('REMOTE_CHANGED'); e.code = 412; throw e; }
      files.set(p, Buffer.from(buf)); return etag(files.get(p));
    },
    async del(p) { files.delete(p); },
    async list(p) { return [...files.keys()].filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)); }
  };
}
function makeDb(p) {
  const db = new Database(p);
  db.exec(`
    CREATE TABLE projects(id INTEGER PRIMARY KEY, name TEXT, updated_at TEXT DEFAULT '');
    CREATE TABLE plan_fact(id INTEGER PRIMARY KEY, project_id INTEGER, number INTEGER, name TEXT,
      progress INTEGER DEFAULT 0, updated_at TEXT DEFAULT '');
    CREATE TABLE pm_fields(id INTEGER PRIMARY KEY, entity TEXT, key TEXT, label TEXT, type TEXT,
      options TEXT DEFAULT '', width INTEGER DEFAULT 110, ord INTEGER DEFAULT 100, visible INTEGER DEFAULT 1,
      created_by TEXT, created_at TEXT, UNIQUE(entity,key));
    CREATE TABLE sync_tombstones(tbl TEXT, row_key TEXT, ts TEXT, device TEXT, PRIMARY KEY(tbl,row_key));
    CREATE TABLE sync_log(id INTEGER PRIMARY KEY, ts TEXT, device TEXT, action TEXT, details TEXT);
    INSERT INTO projects VALUES(1,'Линия №1','2026-01-01T00:00:00');
    INSERT INTO plan_fact VALUES(1,1,1,'Разработка КД',10,'2026-01-01T00:00:00');
    INSERT INTO plan_fact VALUES(2,1,2,'Закупка',0,'2026-01-01T00:00:00');
  `);
  db.close();
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pmsync-'));
const seed = path.join(tmp, 'seed.db'); makeDb(seed);
const cloud = store();
cloud.files.set('projects.db.gz', zlib.gzipSync(fs.readFileSync(seed)));
const A = { dir: path.join(tmp, 'A'), dav: cloud, device: 'A' };
const B = { dir: path.join(tmp, 'B'), dav: cloud, device: 'B' };
const open = (o) => new Database(path.join(o.dir, 'local.db'));
const val = (o, n, col) => open(o).prepare('SELECT ' + col + ' v FROM plan_fact WHERE number=?').get(n);

(async () => {
  await S.ensureLocal(A); await S.ensureLocal(B);

  // 1. правка на A доезжает до B
  let a = open(A); a.prepare("UPDATE plan_fact SET name=?, updated_at=? WHERE number=1").run('КД (правка A)', '2026-02-01T10:00:00'); a.close();
  const r1 = await S.sync(A); assert(r1.pushed, 'A не выгрузил');
  await S.sync(B);
  assert.strictEqual(val(B, 1, 'name').v, 'КД (правка A)', 'правка не доехала до B');
  console.log('1. перенос правки: OK');

  // 2. одновременная правка — побеждает более свежий updated_at
  a = open(A); a.prepare("UPDATE plan_fact SET progress=?, updated_at=? WHERE number=2").run(30, '2026-03-01T10:00:00'); a.close();
  let b = open(B); b.prepare("UPDATE plan_fact SET progress=?, updated_at=? WHERE number=2").run(70, '2026-03-02T10:00:00'); b.close();
  await S.sync(A); const r2 = await S.sync(B);
  assert(r2.conflicts >= 1, 'конфликт не зафиксирован');
  await S.sync(A);
  assert.strictEqual(val(A, 2, 'progress').v, 70, 'победил не самый свежий');
  console.log('2. конфликт по времени: OK (конфликтов ' + r2.conflicts + ')');

  // 3. удаление не воскресает
  a = open(A);
  a.prepare('DELETE FROM plan_fact WHERE number=1').run();
  a.prepare('INSERT OR REPLACE INTO sync_tombstones VALUES(?,?,?,?)').run('plan_fact', JSON.stringify({ number: 1, project_id: 1 }), new Date().toISOString(), 'A');
  a.close();
  await S.sync(A); await S.sync(B);
  assert.strictEqual(val(B, 1, 'name'), undefined, 'удалённая работа воскресла');
  console.log('3. удаление с tombstone: OK');

  // 4. новое поле и его значение доходят
  a = open(A);
  a.exec("ALTER TABLE plan_fact ADD COLUMN site_ready TEXT DEFAULT ''");
  a.prepare("INSERT INTO pm_fields(entity,key,label,type) VALUES('plan_fact','site_ready','Готовность площадки','text')").run();
  a.prepare("UPDATE plan_fact SET site_ready=?, updated_at=? WHERE number=2").run('готово', '2026-04-01T10:00:00');
  a.close();
  await S.sync(A); await S.sync(B); await S.sync(A); await S.sync(B);
  const colsB = open(B).prepare('PRAGMA table_info(plan_fact)').all().map((r) => r.name);
  assert(colsB.includes('site_ready'), 'колонка не появилась у B');
  assert.strictEqual(val(B, 2, 'site_ready').v, 'готово', 'значение нового поля потеряно');
  console.log('4. новое поле и значение: OK');

  // 5. замок чужого устройства
  cloud.files.set('sync.lock', Buffer.from(JSON.stringify({ device: 'X', device_id: 'zzz', ts: Date.now() / 1000 })));
  let busy = false;
  try { await S.sync(A); } catch (e) { busy = /Занято/.test(e.message); }
  assert(busy, 'замок не сработал');
  cloud.files.delete('sync.lock');
  console.log('5. замок синхронизации: OK');

  console.log('ВСЕ ТЕСТЫ СИНХРОНИЗАЦИИ ПРОШЛИ');
})().catch((e) => { console.error('ПРОВАЛ:', e.message); process.exit(1); });