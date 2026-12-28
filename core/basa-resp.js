// Справочник ответственных общей базы Basa_project: таблица responsibles.
const nowIso = () => new Date().toISOString().slice(0, 19);
async function cols(db, t) { try { return (await db.all('PRAGMA table_info("' + t + '")')).map((r) => r.name); } catch (e) { return []; } }
async function ensure(db) {
  await db.run("CREATE TABLE IF NOT EXISTS responsibles(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE NOT NULL,position TEXT DEFAULT '',email TEXT DEFAULT '',phone TEXT DEFAULT '',note TEXT DEFAULT '')");
  const c = await cols(db, 'responsibles');
  for (const [k, t] of [['position', 'TEXT'], ['email', 'TEXT'], ['phone', 'TEXT'], ['note', 'TEXT']]) {
    if (!c.includes(k)) await db.run('ALTER TABLE responsibles ADD COLUMN "' + k + '" ' + t + " DEFAULT ''");
  }
}
async function usage(db) {
  const map = {};
  try {
    const rows = await db.all("SELECT TRIM(responsible) AS name, COUNT(*) AS c FROM plan_fact WHERE IFNULL(TRIM(responsible),'')<>'' GROUP BY TRIM(responsible)");
    rows.forEach((r) => { map[r.name] = r.c; });
  } catch (e) {}
  return map;
}
async function log(db, device, action, details) {
  if (!(await cols(db, 'sync_log')).length) return;
  await db.run('INSERT INTO sync_log(ts,device,action,details) VALUES(?,?,?,?)', [nowIso(), device || 'ProjectManager', action, details]);
}
async function list(db) {
  await ensure(db);
  const u = await usage(db);
  const rows = await db.all('SELECT * FROM responsibles ORDER BY name');
  return rows.map((r) => ({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '', note: r.note || '', tasks: u[r.name] || 0 }));
}
async function importFromTasks(db, device) {
  await ensure(db);
  const rows = await db.all("SELECT DISTINCT TRIM(responsible) AS name FROM plan_fact WHERE IFNULL(TRIM(responsible),'')<>'' ORDER BY 1");
  let added = 0;
  for (const r of rows) {
    const name = String(r.name || '').trim();
    if (!name) continue;
    if ((await db.all('SELECT id FROM responsibles WHERE name=?', [name])).length) continue;
    await db.run("INSERT INTO responsibles(name,position,email,phone,note) VALUES(?,'','','','')", [name]);
    added++;
  }
  if (added) await log(db, device, 'pm_resp_import', String(added));
  return { added, total: (await list(db)).length };
}
async function add(db, r, device) {
  const name = String((r && r.name) || '').trim();
  if (!name) throw new Error('Укажите ФИО ответственного');
  await ensure(db);
  if ((await db.all('SELECT id FROM responsibles WHERE name=?', [name])).length) throw new Error('«' + name + '» уже есть в справочнике');
  const info = await db.run('INSERT INTO responsibles(name,position,email,phone,note) VALUES(?,?,?,?,?)',
    [name, String(r.position || ''), String(r.email || ''), String(r.phone || ''), String(r.note || '')]);
  await log(db, device, 'pm_resp_add', name);
  return { added: name, id: info && info.lastInsertRowid ? Number(info.lastInsertRowid) : null };
}
async function update(db, id, patch, device) {
  await ensure(db);
  const cur = await db.all('SELECT * FROM responsibles WHERE id=?', [Number(id)]);
  if (!cur.length) throw new Error('Запись справочника не найдена');
  const old = cur[0];
  const c = await cols(db, 'responsibles');
  const data = {};
  ['name', 'position', 'email', 'phone', 'note'].forEach((k) => { if (patch && patch[k] !== undefined && c.includes(k)) data[k] = String(patch[k]); });
  if (data.name !== undefined) {
    data.name = data.name.trim();
    if (!data.name) throw new Error('ФИО не может быть пустым');
    if (data.name !== old.name && (await db.all('SELECT id FROM responsibles WHERE name=?', [data.name])).length)
      throw new Error('«' + data.name + '» уже есть в справочнике');
  }
  const keys = Object.keys(data);
  if (!keys.length) return { changed: 0 };
  await db.run('UPDATE responsibles SET ' + keys.map((k) => '"' + k + '"=?').join(',') + ' WHERE id=?', keys.map((k) => data[k]).concat([Number(id)]));
  if (data.name && data.name !== old.name) {
    await db.run('UPDATE plan_fact SET responsible=?, updated_at=? WHERE responsible=?', [data.name, nowIso(), old.name]);
  }
  await log(db, device, 'pm_resp_upd', old.name + (data.name && data.name !== old.name ? ' → ' + data.name : ''));
  return { changed: keys.length, renamed: data.name && data.name !== old.name ? data.name : null };
}
async function remove(db, id, device) {
  await ensure(db);
  const cur = await db.all('SELECT * FROM responsibles WHERE id=?', [Number(id)]);
  if (!cur.length) return { deleted: 0 };
  const r = cur[0];
  const u = await usage(db);
  await db.run('DELETE FROM responsibles WHERE id=?', [Number(id)]);
  await log(db, device, 'pm_resp_del', r.name);
  return { deleted: 1, row: { name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '', note: r.note || '' }, used: u[r.name] || 0 };
}
module.exports = { list, add, update, remove, importFromTasks, ensure, usage };