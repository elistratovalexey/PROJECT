// PM_STEP8: пользовательские поля (совместимо с Basa database.py)
const ident = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s || '');
const TYPES = ['text', 'int', 'float', 'date', 'bool', 'list'];
const SQLT = { int: 'INTEGER', float: 'REAL', bool: 'INTEGER' };
const nowIso = () => new Date().toISOString().slice(0, 19);

async function ensureTable(db) {
  await db.run("CREATE TABLE IF NOT EXISTS pm_fields(id INTEGER PRIMARY KEY AUTOINCREMENT,entity TEXT NOT NULL,key TEXT NOT NULL,label TEXT NOT NULL,type TEXT NOT NULL,options TEXT DEFAULT '',width INTEGER DEFAULT 110,ord INTEGER DEFAULT 100,visible INTEGER DEFAULT 1,created_by TEXT,created_at TEXT,UNIQUE(entity,key))");
}
async function ensureColumns(db) {
  for (const f of await db.all('SELECT * FROM pm_fields')) {
    if (!ident(f.key) || !ident(f.entity)) continue;
    const cols = (await db.all('PRAGMA table_info("' + f.entity + '")')).map((r) => r.name);
    if (cols.length && !cols.includes(f.key))
      await db.run('ALTER TABLE "' + f.entity + '" ADD COLUMN "' + f.key + '" ' + (SQLT[f.type] || 'TEXT') + ' DEFAULT ""');
  }
}
async function list(db) { await ensureTable(db); return db.all('SELECT * FROM pm_fields ORDER BY entity, ord, id'); }
async function add(db, f, device) {
  const key = String(f.key || '').trim(), label = String(f.label || '').trim();
  const entity = f.entity || 'plan_fact', type = f.type || 'text';
  if (!ident(key)) throw new Error('Ключ поля: только латиница, цифры и _');
  if (!label) throw new Error('Укажите название поля');
  if (!TYPES.includes(type)) throw new Error('Неизвестный тип поля');
  if (type === 'list') { try { JSON.parse(f.options || '[]'); } catch (e) { throw new Error('Список значений должен быть JSON-массивом'); } }
  await ensureTable(db);
  const dup = await db.all('SELECT id FROM pm_fields WHERE entity=? AND key=?', [entity, key]);
  if (dup.length) throw new Error('Поле с таким ключом уже есть');
  await db.run('INSERT INTO pm_fields(entity,key,label,type,options,width,ord,visible,created_by,created_at) VALUES(?,?,?,?,?,?,?,1,?,?)',
    [entity, key, label, type, f.options || '', Number(f.width) || 120, Number(f.ord) || 100, device || 'ProjectManager', nowIso()]);
  await ensureColumns(db);
  return { added: key };
}
async function hide(db, id) { await db.run('UPDATE pm_fields SET visible=0 WHERE id=?', [Number(id)]); return { hidden: id }; }
module.exports = { list, add, hide, ensureColumns, TYPES };