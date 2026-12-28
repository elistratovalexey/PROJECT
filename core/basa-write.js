// Запись в plan_fact / plan_fact_links / responsibles по контракту Basa_project.
const pad = (n) => String(n).padStart(2, '0');
const nowIso = () => new Date().toISOString().slice(0, 19);
const UNITS = ['Календарные дни', 'Рабочие дни', 'Недели'];
const LINK_TYPES = ['FS', 'SS', 'FF', 'SF', 'NONE'];
const toRu = (iso) => { if (!iso) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? m[3] + '.' + m[2] + '.' + m[1] : iso; };

function endDate(startRu, qty, unit) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(startRu || '');
  if (!m) return '';
  const n = Number(qty) || 0;
  if (n <= 0) return startRu;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  if (unit === 'Недели') d.setUTCDate(d.getUTCDate() + n * 7);
  else if (unit === 'Рабочие дни') { let a = 0; while (a < n) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) a++; } }
  else d.setUTCDate(d.getUTCDate() + n);
  return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
}
async function cols(db, t) { try { return (await db.all('PRAGMA table_info("' + t + '")')).map((r) => r.name); } catch (e) { return []; } }
async function ensureDir(db, table, name, extra) {
  if (!name) return;
  const c = await cols(db, table);
  if (!c.includes('name')) return;
  if ((await db.all('SELECT name FROM "' + table + '" WHERE name=?', [name])).length) return;
  const f = ['name'].concat(Object.keys(extra || {}).filter((k) => c.includes(k)));
  await db.run('INSERT INTO "' + table + '"(' + f.join(',') + ') VALUES(' + f.map(() => '?').join(',') + ')', [name].concat(f.slice(1).map((k) => extra[k])));
}
async function log(db, device, action, details) {
  if (!(await cols(db, 'sync_log')).length) return;
  await db.run('INSERT INTO sync_log(ts,device,action,details) VALUES(?,?,?,?)', [nowIso(), device || 'ProjectManager', action, details]);
}
async function workRow(db, pid, number) {
  const r = await db.all('SELECT * FROM plan_fact WHERE project_id=? AND number=?', [pid, Number(number)]);
  if (!r.length) throw new Error('Работа №' + number + ' не найдена');
  return r[0];
}
const EDITABLE = ['name', 'work_type', 'status', 'subproject', 'responsible', 'start_plan', 'start_fact', 'end_fact',
  'duration_qty', 'duration_unit', 'progress', 'is_milestone', 'parent_id', 'is_blocked', 'delay_reason',
  'cost_weight', 'notify_days', 'remind_date', 'comment', 'note'];

async function touchDirs(db, pid, data) {
  if (data.responsible) await ensureDir(db, 'responsibles', data.responsible, { position: '' });
  if (data.work_type) await ensureDir(db, 'work_types', data.work_type);
  if (data.status) await ensureDir(db, 'work_statuses', data.status);
  if (data.subproject) {
    const p = await db.all('SELECT name FROM projects WHERE id=?', [pid]);
    await ensureDir(db, 'subprojects', data.subproject, { project_name: p.length ? p[0].name : '' });
  }
}
async function updateWork(db, pid, number, patch, device) {
  const cur = await workRow(db, pid, number);
  const have = await cols(db, 'plan_fact');
  const data = {};
  for (const k of Object.keys(patch || {})) {
    if (!have.includes(k)) continue;
    if (!EDITABLE.includes(k) && !k.startsWith('pm_')) {
      if (!(await db.all('SELECT key FROM pm_fields WHERE entity=? AND key=?', ['plan_fact', k])).length) continue;
    }
    data[k] = patch[k];
  }
  await touchDirs(db, pid, data);
  const start = data.start_plan !== undefined ? data.start_plan : cur.start_plan;
  const qty = data.duration_qty !== undefined ? data.duration_qty : cur.duration_qty;
  const unit = data.duration_unit !== undefined ? data.duration_unit : (cur.duration_unit || UNITS[0]);
  data.duration_unit = UNITS.includes(unit) ? unit : UNITS[0];
  if (have.includes('end_plan')) data.end_plan = endDate(start, qty, data.duration_unit);
  if (have.includes('updated_at')) data.updated_at = nowIso();
  const keys = Object.keys(data);
  if (!keys.length) return { changed: 0 };
  await db.run('UPDATE plan_fact SET ' + keys.map((k) => '"' + k + '"=?').join(',') + ' WHERE project_id=? AND number=?',
    keys.map((k) => data[k]).concat([pid, Number(number)]));
  await log(db, device, 'pm_update', '№' + number + ': ' + keys.join(', '));
  return { changed: keys.length, end_plan: data.end_plan };
}
async function createWork(db, pid, d, device) {
  const have = await cols(db, 'plan_fact');
  const rows = await db.all('SELECT IFNULL(MAX(number),0) m FROM plan_fact WHERE project_id=?', [pid]);
  const number = Number(d.number) > 0 ? Number(d.number) : (rows[0].m + 1);
  if ((await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [pid, number])).length)
    throw new Error('Номер ' + number + ' уже занят');
  await touchDirs(db, pid, d);
  const unit = UNITS.includes(d.duration_unit) ? d.duration_unit : 'Рабочие дни';
  const start = toRu(d.start_plan);
  const v = {
    project_id: pid, number, name: (d.name || 'Новая работа').trim(),
    work_type: d.work_type || '', status: d.status || 'Не начато', subproject: d.subproject || '',
    responsible: d.responsible || '', start_plan: start, start_fact: '', end_fact: '',
    duration_qty: Number(d.duration_qty) || 1, duration_unit: unit,
    end_plan: endDate(start, Number(d.duration_qty) || 1, unit),
    progress: Math.max(0, Math.min(100, Number(d.progress) || 0)),
    is_milestone: d.is_milestone ? 1 : 0, parent_id: Number(d.parent_id) || 0,
    is_blocked: 0, comment: d.comment || '', note: d.comment || '', updated_at: nowIso()
  };
  const keys = Object.keys(v).filter((k) => have.includes(k));
  const cur = await db.run('INSERT INTO plan_fact(' + keys.map((k) => '"' + k + '"').join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')', keys.map((k) => v[k]));
  const id = cur && cur.lastInsertRowid ? Number(cur.lastInsertRowid) : (await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [pid, number]))[0].id;
  if (Number(d.depends_on) > 0) await addLink(db, pid, number, Number(d.depends_on), d.link_type || 'FS', Number(d.lag) || 0, device);
  await log(db, device, 'pm_create', '№' + number + ' ' + v.name);
  return { number, id };
}
async function deleteWork(db, pid, number, device) {
  const r = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [pid, Number(number)]);
  if (!r.length) return { deleted: 0 };
  const id = r[0].id;
  await db.run('DELETE FROM plan_fact_links WHERE project_id=? AND (work_id=? OR depends_on=?)', [pid, id, id]);
  await db.run('UPDATE plan_fact SET parent_id=0 WHERE parent_id=?', [id]);
  await db.run('DELETE FROM plan_fact WHERE project_id=? AND number=?', [pid, Number(number)]);
  await db.run('INSERT OR REPLACE INTO sync_tombstones(tbl,row_key,ts,device) VALUES(?,?,?,?)',
    ['plan_fact', JSON.stringify({ number: Number(number), project_id: pid }), nowIso(), device || 'ProjectManager']);
  await log(db, device, 'pm_delete', '№' + number);
  return { deleted: 1 };
}
async function setParent(db, pid, number, parentNumber, device) {
  const cur = await workRow(db, pid, number);
  let parentId = 0;
  if (parentNumber != null && parentNumber !== '' && Number(parentNumber) > 0) {
    const p = await workRow(db, pid, parentNumber);
    if (p.id === cur.id) throw new Error('Работа не может входить в саму себя');
    const all = await db.all('SELECT id, parent_id FROM plan_fact WHERE project_id=?', [pid]);
    const byId = new Map(all.map((r) => [r.id, r.parent_id]));
    let walk = p.id, guard = 0;
    while (walk && guard++ < 200) { if (walk === cur.id) throw new Error('Нельзя вложить работу в её же потомка'); walk = byId.get(walk); }
    parentId = p.id;
  }
  await db.run('UPDATE plan_fact SET parent_id=?, updated_at=? WHERE project_id=? AND number=?', [parentId, nowIso(), pid, Number(number)]);
  await log(db, device, 'pm_parent', '№' + number + ' → ' + (parentNumber || 'корень'));
  return { parent_id: parentId };
}
async function listLinks(db, pid) {
  if (!(await cols(db, 'plan_fact_links')).length) return [];
  const rows = await db.all('SELECT * FROM plan_fact_links WHERE project_id=?', [pid]);
  const works = await db.all('SELECT id, number, name FROM plan_fact WHERE project_id=?', [pid]);
  const m = new Map(works.map((w) => [w.id, w]));
  return rows.map((l) => ({
    id: l.id, work_id: l.work_id, depends_on: l.depends_on, link_type: l.link_type || 'FS', lag_days: Number(l.lag_days) || 0,
    work_number: m.get(l.work_id) ? m.get(l.work_id).number : null, work_name: m.get(l.work_id) ? m.get(l.work_id).name : '—',
    dep_number: m.get(l.depends_on) ? m.get(l.depends_on).number : null, dep_name: m.get(l.depends_on) ? m.get(l.depends_on).name : '—'
  })).filter((l) => l.work_number != null && l.dep_number != null);
}
async function addLink(db, pid, number, depNumber, type, lag, device) {
  const t = LINK_TYPES.includes(type) ? type : 'FS';
  const w = await workRow(db, pid, number), d = await workRow(db, pid, depNumber);
  if (w.id === d.id) throw new Error('Работа не может зависеть от самой себя');
  const links = await db.all('SELECT work_id, depends_on FROM plan_fact_links WHERE project_id=?', [pid]);
  const preds = new Map();
  links.forEach((l) => { const a = preds.get(l.work_id) || []; a.push(l.depends_on); preds.set(l.work_id, a); });
  const stack = t === 'NONE' ? [] : [d.id], seen = new Set();
  while (stack.length) { const x = stack.pop(); if (x === w.id) throw new Error('Такая связь создаёт цикл зависимостей'); if (seen.has(x)) continue; seen.add(x); (preds.get(x) || []).forEach((y) => stack.push(y)); }
  if ((await db.all('SELECT id FROM plan_fact_links WHERE project_id=? AND work_id=? AND depends_on=?', [pid, w.id, d.id])).length)
    throw new Error('Такая зависимость уже есть');
  await db.run('INSERT INTO plan_fact_links(project_id,work_id,depends_on,link_type,lag_days) VALUES(?,?,?,?,?)', [pid, w.id, d.id, t, Number(lag) || 0]);
  await log(db, device, 'pm_link', '№' + number + ' ' + t + ' №' + depNumber);
  return { added: 1, type: t };
}
async function deleteLink(db, id, device) {
  await db.run('DELETE FROM plan_fact_links WHERE id=?', [Number(id)]);
  await log(db, device, 'pm_unlink', String(id));
  return { deleted: 1 };
}
async function listResponsibles(db) {
  if (!(await cols(db, 'responsibles')).length) return [];
  return db.all('SELECT * FROM responsibles ORDER BY name');
}
async function addResponsible(db, r, device) {
  const name = String(r.name || '').trim();
  if (!name) throw new Error('Укажите ФИО');
  if ((await db.all('SELECT id FROM responsibles WHERE name=?', [name])).length) throw new Error('Такой ответственный уже есть');
  const c = await cols(db, 'responsibles');
  const v = { name, position: r.position || '', email: r.email || '', phone: r.phone || '', note: r.note || '' };
  const keys = Object.keys(v).filter((k) => c.includes(k));
  await db.run('INSERT INTO responsibles(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')', keys.map((k) => v[k]));
  await log(db, device, 'pm_resp_add', name);
  return { added: name };
}
async function updateResponsible(db, id, patch, device) {
  const c = await cols(db, 'responsibles');
  const keys = Object.keys(patch || {}).filter((k) => c.includes(k) && k !== 'id');
  if (!keys.length) return { changed: 0 };
  await db.run('UPDATE responsibles SET ' + keys.map((k) => '"' + k + '"=?').join(',') + ' WHERE id=?', keys.map((k) => patch[k]).concat([Number(id)]));
  await log(db, device, 'pm_resp_upd', String(id));
  return { changed: keys.length };
}
async function deleteResponsible(db, id, device) {
  const r = await db.all('SELECT name FROM responsibles WHERE id=?', [Number(id)]);
  await db.run('DELETE FROM responsibles WHERE id=?', [Number(id)]);
  await log(db, device, 'pm_resp_del', r.length ? r[0].name : String(id));
  return { deleted: 1, name: r.length ? r[0].name : '' };
}
module.exports = { updateWork, createWork, deleteWork, setParent, listLinks, addLink, deleteLink,
  listResponsibles, addResponsible, updateResponsible, deleteResponsible, endDate, toRu, UNITS, LINK_TYPES, EDITABLE };