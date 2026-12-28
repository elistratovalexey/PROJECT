// Чтение базы проектов Basa_project (projects.db из облака Mail).
const parseDate = (s) => {
  if (!s) return null;
  const t = String(s).trim();
  let m = t.match(/^(\d{2})\.(\d{2})\.(\d{4})$/); if (m) return m[3] + '-' + m[2] + '-' + m[1];
  m = t.match(/^(\d{2})\.(\d{2})\.(\d{2})$/); if (m) return '20' + m[3] + '-' + m[2] + '-' + m[1];
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return null;
};
function durationDays(qty, unit) {
  const n = Number(qty) || 0;
  if (n <= 0) return 1;
  if (/недел/i.test(unit || '')) return Math.max(1, Math.round(n * 5));
  if (/рабоч/i.test(unit || '')) return Math.max(1, Math.round(n));
  return Math.max(1, Math.round(n * 5 / 7));            // календарные → рабочие
}
function stageOf(w) {
  const t = String(w || '').toLowerCase();
  if (/констру|черт|проектир|(^|[^а-яё])кд([^а-яё]|$)/i.test(t)) return 'design';
  if (/материал/i.test(t)) return 'materials';
  if (/закуп|заказ|поставк|комплект/i.test(t)) return /коротк|быстр/i.test(t) ? 'procure_short' : 'procure_long';
  if (/изготов|производ|механ|токар|фрезер|сварк/i.test(t)) return 'manufacturing';
  if (/сборк/i.test(t)) return 'assembly';
  if (/испыт|тест|проверк/i.test(t)) return 'testing';
  if (/транспорт|доставк|перевоз/i.test(t)) return 'transport';
  if (/монтаж|установк/i.test(t)) return 'installation';
  if (/пнр|пуско|наладк/i.test(t)) return 'commissioning';
  if (/програм|плк|soft|\bпо\b/i.test(t)) return 'software';
  if (/акт|сдач|при[её]м/i.test(t)) return 'acceptance';
  return 'manufacturing';
}
function roleOf(s) {
  const t = String(s || '').toLowerCase();
  if (/конструктор|кб/.test(t)) return 'designer';
  if (/слесар/.test(t)) return 'fitter';
  if (/монтаж/.test(t)) return 'installer';
  if (/закуп|снабж/.test(t)) return 'purchaser';
  if (/электрон|электрик/.test(t)) return 'electronics';
  if (/программ|it\b/.test(t)) return 'programmer';
  return 'technologist';
}
async function columns(db, table) {
  try { return (await db.all('PRAGMA table_info(' + table + ')')).map((r) => r.name); }
  catch (e) { return []; }
}
async function listProjects(db) {
  const c = await columns(db, 'projects');
  if (!c.includes('name')) throw new Error('В базе нет таблицы projects — проверьте папку облака (BasaProject)');
  const extra = ['contract_date', 'delivery_address', 'path'].filter((x) => c.includes(x));
  const sql = 'SELECT id, name' + (extra.length ? ', ' + extra.join(', ') : '') + ' FROM projects ORDER BY name';
  return (await db.all(sql)).map((r) => ({
    id: String(r.id), name: r.name || ('Проект ' + r.id),
    contract_date: parseDate(r.contract_date) || '', address: r.delivery_address || ''
  }));
}
async function readProject(db, id) {
  const pid = Number(id);
  const prow = (await db.all('SELECT * FROM projects WHERE id=?', [pid]))[0];
  if (!prow) throw new Error('Проект не найден в базе');
  if (!(await columns(db, 'plan_fact')).length) throw new Error('В базе нет таблицы plan_fact');
  const rows = await db.all('SELECT * FROM plan_fact WHERE project_id=? ORDER BY number, id', [pid]);
  const links = (await columns(db, 'plan_fact_links')).length
    ? await db.all('SELECT * FROM plan_fact_links WHERE project_id=?', [pid]) : [];
  const resp = (await columns(db, 'responsibles')).length
    ? await db.all('SELECT * FROM responsibles ORDER BY name') : [];
  const tasks = rows.map((r) => ({
    id: 'pf' + r.id,
    name: r.name || 'Работа',
    raw_name: r.name || '',
    raw_name: r.name || '',
    stage: stageOf(r.work_type), work_type: r.work_type || '',
    duration_days: durationDays(r.duration_qty, r.duration_unit),
    not_before: parseDate(r.start_plan), progress: Number(r.progress) || 0,
    status: r.status || '', responsible: r.responsible || '', subproject: r.subproject || '',
    start_plan: parseDate(r.start_plan), end_plan: parseDate(r.end_plan),
    start_fact: parseDate(r.start_fact), end_fact: parseDate(r.end_fact),
    number: r.number == null ? '' : String(r.number),
    parent_id: r.parent_id && Number(r.parent_id) > 0 ? 'pf' + r.parent_id : null,
    is_milestone: Number(r.is_milestone) || 0
  }));
  const ids = new Set(tasks.map((t) => t.id));
  const deps = links.filter((l) => l.link_type && l.link_type !== 'NONE')
    .map((l) => ({ id: 'ln' + l.id, pred_id: 'pf' + l.depends_on, succ_id: 'pf' + l.work_id,
                   type: l.link_type, lag: Number(l.lag_days) || 0 }))
    .filter((d) => ids.has(d.pred_id) && ids.has(d.succ_id));
  const names = Array.from(new Set(tasks.map((t) => t.responsible).filter(Boolean)));
  const resources = names.map((n, i) => {
    const r = resp.find((x) => x.name === n) || {};
    return { id: 'r' + i, name: n, role: roleOf(r.position || n), department: r.position || '', capacity: 1 };
  });
  const alloc = tasks.filter((t) => t.responsible).map((t) => ({
    task_id: t.id, resource_id: resources.find((r) => r.name === t.responsible).id, units: 1
  }));
  const today = new Date().toISOString().slice(0, 10);
  const starts = tasks.map((t) => t.not_before).filter(Boolean).sort();
  const ends = tasks.map((t) => t.end_plan).filter(Boolean).sort();
  const start = starts[0] || parseDate(prow.contract_date) || today;
  const deadline = parseDate(prow.deadline || prow.delivery_date || '') || ends[ends.length - 1] || start;
  return {
    project: { id: 'basa' + pid, name: prow.name, start_date: start, deadline: deadline < start ? start : deadline, priority: 5 },
    tasks,
    deps: deps.map((d) => {
      const s = tasks.find((t) => t.id === d.succ_id), p = tasks.find((t) => t.id === d.pred_id);
      return Object.assign({}, d, { raw_id: Number(String(d.id).replace(/^ln/, '')), work_number: s ? s.number : null, work_name: s ? s.name : '—', dep_number: p ? p.number : null, dep_name: p ? p.name : '—' });
    }),
    links_all: links.map((l) => {
      const s = tasks.find((t) => t.id === 'pf' + l.work_id), p = tasks.find((t) => t.id === 'pf' + l.depends_on);
      const ty = l.link_type || 'FS';
      return { id: 'ln' + l.id, raw_id: l.id, pred_id: 'pf' + l.depends_on, succ_id: 'pf' + l.work_id,
        type: ty, lag: Number(l.lag_days) || 0, active: ty !== 'NONE',
        work_number: s ? s.number : null, work_name: s ? s.name : '—', dep_number: p ? p.number : null, dep_name: p ? p.name : '—' };
    }).filter((l) => l.work_number != null && l.dep_number != null),
    alloc: alloc.map((a) => Object.assign({}, a, { res_id: a.resource_id, load: a.units })),
    resources: resources.map((r) => Object.assign({}, r, { title: r.name, role_ru: r.role, department: r.department || '' })),
    source: 'Basa_project / plan_fact'
  };
}
module.exports = { listProjects, readProject, parseDate, durationDays, stageOf, roleOf };
