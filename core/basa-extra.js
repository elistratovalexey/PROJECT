// Создание задач, иерархия, связи и справочник ответственных в общей базе.
const nowIso = () => new Date().toISOString().slice(0, 19);
const pad = (n) => String(n).padStart(2, '0');
const toRu = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); if (m) return m[3] + '.' + m[2] + '.' + m[1]; return String(s || ''); };
const cols = async (db, t) => (await db.all('PRAGMA table_info("' + t + '")')).map((r) => r.name);
const pid = (project) => Number(String(project).replace(/^basa/, ''));

function endPlan(startRu, qty, unit) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(toRu(startRu));
  if (!m) return '';
  const n = Number(qty) || 0;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  if (n <= 0) return toRu(startRu);
  if (unit === 'Недели') d.setUTCDate(d.getUTCDate() + n * 7);
  else if (unit === 'Рабочие дни') { let k = 0; while (k < n) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) k++; } }
  else d.setUTCDate(d.getUTCDate() + n);
  return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
}

async function create(db, project, data, device) {
  const p = pid(project);
  const have = await cols(db, 'plan_fact');
  const rows = await db.all('SELECT MAX(number) m FROM plan_fact WHERE project_id=?', [p]);
  const number = Number((rows[0] && rows[0].m) || 0) + 1;
  const start = toRu(data.start_plan);
  const unit = ['Календарные дни', 'Рабочие дни', 'Недели'].includes(data.duration_unit) ? data.duration_unit : 'Календарные дни';
  const row = { project_id: p, number, name: String(data.name || '').trim(), work_type: data.work_type || '', subproject: data.subproject || '',
    responsible: data.responsible || '', status: data.status || 'Не начато', progress: Number(data.progress) || 0,
    parent_id: Number(data.parent_id) || 0, start_plan: start, duration_qty: Number(data.duration_qty) || 1,
    duration_unit: unit, end_plan: endPlan(start, data.duration_qty, unit) };
  if (have.includes('updated_at')) row.updated_at = nowIso();
  const keys = Object.keys(row).filter((k) => have.includes(k));
  await db.run('INSERT INTO plan_fact(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')', keys.map((k) => row[k]));
  const me = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [p, number]);
  if (data.depends_on && me.length) {
    const dep = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [p, Number(data.depends_on)]);
    if (dep.length) await linkAdd(db, p, number, Number(data.depends_on), data.link_type || 'FS', Number(data.lag) || 0);
  }
  if (data.responsible) await respAdd(db, { name: data.responsible }).catch(() => {});
  await log(db, device, 'create', '№' + number + ' ' + row.name);
  return { number };
}

async function parent(db, project, number, parentNumber) {
  const p = pid(project);
  let target = 0;
  if (parentNumber !== '' && parentNumber != null) {
    const r = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [p, Number(parentNumber)]);
    if (!r.length) throw new Error('Задача-родитель не найдена');
    target = r[0].id;
  }
  await db.run('UPDATE plan_fact SET parent_id=? WHERE project_id=? AND number=?', [target, p, Number(number)]);
  return { parent_id: target };
}

async function linkAdd(db, project, number, depends, type, lag) {
  const p = pid(project);
  const w = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [p, Number(number)]);
  const d = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [p, Number(depends)]);
  if (!w.length || !d.length) throw new Error('Не найдены задачи для связи');
  if (w[0].id === d[0].id) throw new Error('Задача не может зависеть от самой себя');
  const t = ['FS', 'SS', 'FF', 'SF', 'NONE'].includes(type) ? type : 'FS';
  await db.run('INSERT OR REPLACE INTO plan_fact_links(project_id,work_id,depends_on,link_type,lag_days) VALUES(?,?,?,?,?)', [p, w[0].id, d[0].id, t, Number(lag) || 0]);
  return { added: t };
}
async function linkDel(db, id) { await db.run('DELETE FROM plan_fact_links WHERE id=?', [Number(id)]); return { deleted: id }; }

async function respList(db) {
  const have = await cols(db, 'responsibles');
  if (!have.length) return [];
  const rows = await db.all('SELECT * FROM responsibles ORDER BY name');
  const tasks = await db.all('SELECT responsible, COUNT(*) c FROM plan_fact GROUP BY responsible');
  const map = new Map(tasks.map((t) => [t.responsible, t.c]));
  return rows.map((r) => ({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '', tasks: map.get(r.name) || 0 }));
}
async function respAdd(db, f) {
  const name = String(f.name || '').trim();
  if (!name) throw new Error('Укажите ФИО');
  const dup = await db.all('SELECT id FROM responsibles WHERE name=?', [name]);
  if (dup.length) return { id: dup[0].id, exists: true };
  const have = await cols(db, 'responsibles');
  const row = { name, position: f.position || '', email: f.email || '', phone: f.phone || '', note: f.note || '' };
  const keys = Object.keys(row).filter((k) => have.includes(k));
  await db.run('INSERT INTO responsibles(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')', keys.map((k) => row[k]));
  const r = await db.all('SELECT id FROM responsibles WHERE name=?', [name]);
  return { id: r.length ? r[0].id : null };
}
async function respUpdate(db, id, patch) {
  const cur = await db.all('SELECT * FROM responsibles WHERE id=?', [Number(id)]);
  if (!cur.length) throw new Error('Запись не найдена');
  const have = await cols(db, 'responsibles');
  const data = {};
  ['name', 'position', 'email', 'phone', 'note'].forEach((k) => { if (patch[k] !== undefined && have.includes(k)) data[k] = patch[k]; });
  const keys = Object.keys(data);
  if (keys.length) await db.run('UPDATE responsibles SET ' + keys.map((k) => k + '=?').join(',') + ' WHERE id=?', keys.map((k) => data[k]).concat([Number(id)]));
  let renamed = 0;
  if (data.name && data.name !== cur[0].name) {
    const r = await db.run('UPDATE plan_fact SET responsible=? WHERE responsible=?', [data.name, cur[0].name]);
    renamed = (r && r.changes) || 0;
  }
  return { updated: id, renamed };
}
async function respDel(db, id) {
  const cur = await db.all('SELECT * FROM responsibles WHERE id=?', [Number(id)]);
  await db.run('DELETE FROM responsibles WHERE id=?', [Number(id)]);
  return { deleted: id, row: cur[0] || null };
}
async function respImport(db) {
  const names = Array.from(new Set((await db.all('SELECT DISTINCT responsible r FROM plan_fact')).map((x) => x.r).filter(Boolean)));
  let added = 0;
  for (const n of names) { const r = await respAdd(db, { name: n }); if (!r.exists) added++; }
  return { added };
}
async function log(db, device, action, details) {
  if (!(await cols(db, 'sync_log')).length) return;
  await db.run('INSERT INTO sync_log(ts,device,action,details) VALUES(?,?,?,?)', [nowIso(), device || 'ProjectManager', action, details]);
}

async function dispatch(db, method, a, device) {
  if (method === 'basa.create') return create(db, a.project, a.data || {}, device);
  if (method === 'basa.parent') return parent(db, a.project, a.number, a.parent);
  if (method === 'basa.link.add') return linkAdd(db, a.project, a.number, a.depends, a.type, a.lag);
  if (method === 'basa.link.del') return linkDel(db, a.id);
  if (method === 'basa.resp.list') return respList(db);
  if (method === 'basa.resp.add') return respAdd(db, a);
  if (method === 'basa.resp.update') return respUpdate(db, a.id, a.patch || {});
  if (method === 'basa.resp.del') return respDel(db, a.id);
  if (method === 'basa.resp.import') return respImport(db);
  throw new Error('Неизвестная команда: ' + method);
}
module.exports = { dispatch };