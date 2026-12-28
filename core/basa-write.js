// PM_STEP6: запись в plan_fact по контракту Basa_project.
const pad = (n) => String(n).padStart(2, '0');
const toRu = (iso) => { if (!iso) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? m[3] + '.' + m[2] + '.' + m[1] : iso; };
const nowIso = () => new Date().toISOString().slice(0, 19);
const UNITS = ['Календарные дни', 'Рабочие дни', 'Недели'];

function endDate(startRu, qty, unit) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(startRu || '');
  if (!m) return '';
  const n = Number(qty) || 0;
  if (n <= 0) return startRu;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  if (unit === 'Недели') d.setUTCDate(d.getUTCDate() + n * 7);
  else if (unit === 'Рабочие дни') { let added = 0; while (added < n) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) added++; } }
  else d.setUTCDate(d.getUTCDate() + n);
  return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
}

async function cols(db, t) { return (await db.all('PRAGMA table_info(' + t + ')')).map((r) => r.name); }

async function ensureDirectory(db, table, name, extra) {
  if (!name) return;
  const c = await cols(db, table);
  if (!c.includes('name')) return;
  const found = await db.all('SELECT name FROM ' + table + ' WHERE name=?', [name]);
  if (found.length) return;
  const fields = ['name'].concat(Object.keys(extra || {}).filter((k) => c.includes(k)));
  const vals = [name].concat(fields.slice(1).map((k) => extra[k]));
  await db.run('INSERT INTO ' + table + '(' + fields.join(',') + ') VALUES(' + fields.map(() => '?').join(',') + ')', vals);
}

// Поля, которые PM имеет право менять напрямую (остальное — через реестр)
const EDITABLE = ['name', 'work_type', 'status', 'subproject', 'responsible',
  'start_plan', 'start_fact', 'end_fact', 'duration_qty', 'duration_unit',
  'progress', 'is_milestone', 'parent_id', 'is_blocked', 'delay_reason',
  'cost_weight', 'notify_days', 'remind_date', 'comment', 'note'];

async function updateWork(db, projectId, number, patch, device) {
  const rows = await db.all('SELECT * FROM plan_fact WHERE project_id=? AND number=?', [projectId, number]);
  if (!rows.length) throw new Error('Работа не найдена: проект ' + projectId + ', №' + number);
  const cur = rows[0];
  const have = await cols(db, 'plan_fact');
  const data = {};
  for (const k of Object.keys(patch)) {
    if (!have.includes(k)) continue;
    if (!EDITABLE.includes(k) && !k.startsWith('pm_')) {
      const reg = await db.all('SELECT key FROM pm_fields WHERE entity=? AND key=?', ['plan_fact', k]);
      if (!reg.length) continue;
    }
    data[k] = patch[k];
  }
  if (data.responsible) await ensureDirectory(db, 'responsibles', data.responsible, { position: '' });
  if (data.work_type) await ensureDirectory(db, 'work_types', data.work_type);
  if (data.status) await ensureDirectory(db, 'work_statuses', data.status);

  const start = data.start_plan !== undefined ? data.start_plan : cur.start_plan;
  const qty = data.duration_qty !== undefined ? data.duration_qty : cur.duration_qty;
  const unit = data.duration_unit !== undefined ? data.duration_unit : (cur.duration_unit || UNITS[0]);
  data.duration_unit = UNITS.includes(unit) ? unit : UNITS[0];
  data.end_plan = endDate(start, qty, data.duration_unit);
  if (have.includes('updated_at')) data.updated_at = nowIso();

  const keys = Object.keys(data);
  if (!keys.length) return { changed: 0 };
  await db.run('UPDATE plan_fact SET ' + keys.map((k) => k + '=?').join(',') + ' WHERE project_id=? AND number=?',
    keys.map((k) => data[k]).concat([projectId, number]));
  if ((await cols(db, 'sync_log')).length) {
    await db.run('INSERT INTO sync_log(ts,device,action,details) VALUES(?,?,?,?)',
      [nowIso(), device || 'ProjectManager', 'pm_update', '№' + number + ': ' + keys.join(', ')]);
  }
  return { changed: keys.length, end_plan: data.end_plan };
}

async function deleteWork(db, projectId, number, device) {
  const rows = await db.all('SELECT id FROM plan_fact WHERE project_id=? AND number=?', [projectId, number]);
  if (!rows.length) return { deleted: 0 };
  const id = rows[0].id;
  await db.run('DELETE FROM plan_fact_links WHERE project_id=? AND (work_id=? OR depends_on=?)', [projectId, id, id]);
  await db.run('UPDATE plan_fact SET parent_id=0 WHERE parent_id=?', [id]);
  await db.run('DELETE FROM plan_fact WHERE project_id=? AND number=?', [projectId, number]);
  const key = JSON.stringify({ number: number, project_id: projectId });
  await db.run('INSERT OR REPLACE INTO sync_tombstones(tbl,row_key,ts,device) VALUES(?,?,?,?)',
    ['plan_fact', key, nowIso(), device || 'ProjectManager']);
  return { deleted: 1 };
}

module.exports = { updateWork, deleteWork, endDate, toRu, UNITS, EDITABLE };