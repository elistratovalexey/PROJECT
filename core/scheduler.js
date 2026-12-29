// Планировщик: CPM + выравнивание по исполнителям.
// Сроки поставки (закупки, материалы, транспортировка) идут параллельно и не занимают человека.
const { STAGES, ROLES } = require('./schema');
const LEAD = new Set(['procure_long', 'procure_short', 'materials', 'transport']);

const toDate = (s) => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const isWork = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
function roll(d) { const x = new Date(d); while (!isWork(x)) x.setUTCDate(x.getUTCDate() + 1); return x; }
function addWd(start, n) { const d = roll(start); let c = 0; while (c < n) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) c++; } return d; }
function wdBetween(a, b) { if (b < a) return 0; let c = 0; const d = new Date(a); let g = 0; while (d < b && g++ < 20000) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) c++; } return c; }

const esFrom = (d, p, t) => { const l = Number(d.lag) || 0;
  if (d.type === 'SS') return p.es + l;
  if (d.type === 'FF') return p.ef + l - t.dur;
  if (d.type === 'SF') return p.es + l - t.dur;
  return p.ef + l; };
const lfFrom = (d, s, t) => { const l = Number(d.lag) || 0;
  if (d.type === 'SS') return s.ls - l + t.dur;
  if (d.type === 'FF') return s.lf - l;
  if (d.type === 'SF') return s.lf - l + t.dur;
  return s.ls - l; };

function cpm(tasks, deps) {
  const T = new Map();
  tasks.forEach((t) => T.set(t.id, Object.assign({}, t, { es: 0, ef: t.dur, ls: 0, lf: 0, slack: 0 })));
  const succ = new Map(), pred = new Map();
  tasks.forEach((t) => { succ.set(t.id, []); pred.set(t.id, []); });
  deps.forEach((d) => { if (T.has(d.pred_id) && T.has(d.succ_id)) { succ.get(d.pred_id).push(d); pred.get(d.succ_id).push(d); } });
  const indeg = new Map(); tasks.forEach((t) => indeg.set(t.id, pred.get(t.id).length));
  const q = tasks.filter((t) => indeg.get(t.id) === 0).map((t) => t.id); const order = [];
  while (q.length) { const i = q.shift(); order.push(i);
    for (const d of succ.get(i)) { indeg.set(d.succ_id, indeg.get(d.succ_id) - 1); if (indeg.get(d.succ_id) === 0) q.push(d.succ_id); } }
  if (order.length !== tasks.length) throw new Error('Цикл в зависимостях задач');
  for (const i of order) { const t = T.get(i); let es = t.nb || 0;
    for (const d of pred.get(i)) es = Math.max(es, esFrom(d, T.get(d.pred_id), t));
    t.es = es; t.ef = es + t.dur; }
  const finish = tasks.length ? Math.max.apply(null, Array.from(T.values()).map((t) => t.ef)) : 0;
  for (const i of order.slice().reverse()) { const t = T.get(i); let lf = finish;
    for (const d of succ.get(i)) lf = Math.min(lf, lfFrom(d, T.get(d.succ_id), t));
    t.lf = lf; t.ls = lf - t.dur; t.slack = t.ls - t.es; }
  return { T, finish };
}

function capsFrom(alloc, scale, extra) {
  const base = new Map();
  alloc.forEach((a) => { if (!base.has(a.resource_id)) base.set(a.resource_id, Number(a.capacity) || 1); });
  const caps = new Map(); base.forEach((v, k) => caps.set(k, v * (scale || 1)));
  if (extra) caps.set(extra.id, (caps.get(extra.id) || 0) + extra.units);
  return caps;
}

function level(tasks, deps, alloc, caps, consume) {
  const r = cpm(tasks, deps); const use = new Map();
  const day = (rid, d) => { if (!use.has(rid)) use.set(rid, new Map()); return use.get(rid).get(d) || 0; };
  const add = (rid, d, u) => use.get(rid).set(d, day(rid, d) + u);
  const placed = new Map();
  const queue = Array.from(r.T.values()).sort((a, b) => (a.es - b.es) || (b.prio - a.prio) || String(a.id).localeCompare(String(b.id)));
  for (const t of queue) {
    let es = t.nb || 0;
    for (const d of deps) if (d.succ_id === t.id && placed.has(d.pred_id)) es = Math.max(es, esFrom(d, placed.get(d.pred_id), t));
    const need = consume.has(t.id) ? alloc.filter((a) => a.task_id === t.id) : [];
    let s = es, guard = 0;
    while (guard++ < 6000) {
      const ok = need.every((a) => { const cap = caps.has(a.resource_id) ? caps.get(a.resource_id) : 1;
        for (let d = s; d < s + t.dur; d++) if (day(a.resource_id, d) + a.units > cap + 1e-9) return false; return true; });
      if (ok) break; s++;
    }
    need.forEach((a) => { for (let d = s; d < s + t.dur; d++) add(a.resource_id, d, a.units); });
    placed.set(t.id, Object.assign({}, t, { es: s, ef: s + t.dur }));
  }
  const finish = placed.size ? Math.max.apply(null, Array.from(placed.values()).map((t) => t.ef)) : 0;
  return { placed, finish };
}

function overloads(T, alloc, start, consume) {
  const busy = new Map();
  for (const a of alloc) { const t = T.get(a.task_id); if (!t || !consume.has(t.id)) continue;
    for (let d = t.es; d < t.ef; d++) { const k = a.resource_id + ':' + d;
      const cur = busy.get(k) || { resource_id: a.resource_id, name: a.name || '—', role: a.role, capacity: Number(a.capacity) || 1, day: d, units: 0, tasks: [] };
      cur.units += Number(a.units) || 1; cur.tasks.push(t.name); busy.set(k, cur); } }
  return Array.from(busy.values()).filter((x) => x.units > x.capacity + 1e-9)
    .map((x) => Object.assign({}, x, { date: fmt(addWd(start, x.day)), role_ru: ROLES[x.role] || x.role || '' }));
}

function plan(data) {
  const project = data.project, start = toDate(project.start_date);
  const tasks = (data.tasks || []).map((t) => ({ id: t.id, name: t.name, stage: t.stage,
    dur: Math.max(1, Number(t.duration_days) || 1), prio: Number(project.priority) || 5, progress: Number(t.progress) || 0,
    nb: t.not_before ? wdBetween(start, toDate(t.not_before)) : 0 }));
  const ids = new Set(tasks.map((t) => t.id));
  const deps = (data.deps || []).filter((d) => ids.has(d.pred_id) && ids.has(d.succ_id) && d.type !== 'NONE');
  const alloc = (data.alloc || []).filter((a) => ids.has(a.task_id)).map((a) => Object.assign({}, a, { units: Number(a.units) || 1, capacity: Number(a.capacity) || 1 }));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const consume = new Set(tasks.filter((t) => !LEAD.has(t.stage) && t.progress < 100 && alloc.some((a) => a.task_id === t.id)).map((t) => t.id));
  const explain = 'Закупки, материалы и транспортировка считаются сроками поставки: они идут параллельно и не занимают исполнителя. Люди выравниваются только по работам (конструирование, изготовление, сборка, монтаж, ПНР и т. п.).';
  const deadlineWd = wdBetween(start, toDate(project.deadline));
  if (!tasks.length) return { project, start_date: project.start_date, deadline: project.deadline,
    finish_cpm: project.start_date, finish_leveled: project.start_date, deficit_days: 0, deficit_cpm: 0,
    critical_path: [], tasks: [], conflicts: [], scenarios: [], suggestions: ['Добавьте задачи в проект'], explain };

  const base = cpm(tasks, deps);
  const caps = capsFrom(alloc);
  const lev = level(tasks, deps, alloc, caps, consume);
  const conflicts = overloads(base.T, alloc, start, consume);
  const deficit = lev.finish - deadlineWd;
  const deficitCpm = base.finish - deadlineWd;

  const score = new Map(); conflicts.forEach((c) => score.set(c.resource_id, (score.get(c.resource_id) || 0) + 1));
  const sorted = Array.from(score.entries()).sort((a, b) => b[1] - a[1]);
  const bnId = sorted.length ? sorted[0][0] : null;
  const bn = bnId ? alloc.find((a) => a.resource_id === bnId) : null;
  const critical = Array.from(base.T.values()).filter((t) => t.slack <= 0);
  const critIds = new Set(critical.map((t) => t.id));
  const crash = tasks.map((t) => (critIds.has(t.id) && !LEAD.has(t.stage)) ? Object.assign({}, t, { dur: Math.max(1, Math.round(t.dur * 0.8)) }) : t);
  const ft = deps.map((d) => (d.type === 'FS' && critIds.has(d.pred_id) && critIds.has(d.succ_id))
    ? Object.assign({}, d, { type: 'SS', lag: Math.max(1, Math.ceil(base.T.get(d.pred_id).dur * 0.3)) }) : d);

  const scenarios = [
    { key: 'base', title: 'Базовый план (с учётом людей)', finish: lev.finish },
    { key: 'cpm', title: 'Без учёта людей (только сроки и связи)', finish: base.finish },
    { key: 'overtime', title: 'Сверхурочные +25% ёмкости', finish: level(tasks, deps, alloc, capsFrom(alloc, 1.25), consume).finish },
    bn ? { key: 'extra', title: 'Доп. специалист: ' + (bn.name || 'исполнитель'), finish: level(tasks, deps, alloc, capsFrom(alloc, 1, { id: bnId, units: 1 }), consume).finish } : null,
    { key: 'crash', title: 'Сжатие критических работ на 20%', finish: level(crash, deps, alloc, caps, consume).finish },
    { key: 'fasttrack', title: 'Fast-track: FS→SS на критическом пути', finish: level(tasks, ft, alloc, caps, consume).finish }
  ].filter(Boolean).map((s) => Object.assign({}, s, {
    finish_date: fmt(addWd(start, Math.max(0, s.finish - 1))),
    gain_days: lev.finish - s.finish, meets_deadline: s.finish <= deadlineWd }));

  const suggestions = [];
  if (deficit > 0) {
    suggestions.push('План с учётом людей выходит за срок на ' + deficit + ' раб. дн. (финиш ' + fmt(addWd(start, lev.finish - 1)) + ', срок ' + project.deadline + ').');
    if (deficitCpm <= 0) suggestions.push('Без выравнивания по людям срок соблюдается (финиш ' + fmt(addWd(start, Math.max(0, base.finish - 1))) + ') — узкое место в загрузке исполнителей, а не в сроках поставки.');
    scenarios.filter((s) => s.key !== 'base' && s.gain_days > 0).sort((a, b) => b.gain_days - a.gain_days)
      .forEach((s) => suggestions.push(s.title + ' → выигрыш ' + s.gain_days + ' дн., финиш ' + s.finish_date + (s.meets_deadline ? ' — В СРОК' : ' — всё ещё поздно')));
    const combo = level(crash, ft, alloc, capsFrom(alloc, 1.25, bn ? { id: bnId, units: 1 } : null), consume).finish;
    suggestions.push('Комбинация всех мер → финиш ' + fmt(addWd(start, Math.max(0, combo - 1))) + (combo <= deadlineWd ? ' — В СРОК' : ' — нужен пересмотр объёма'));
    critical.sort((a, b) => b.dur - a.dur).slice(0, 3).forEach((t) => suggestions.push('Критическая задача «' + t.name + '» (' + (STAGES[t.stage] || t.stage) + ', ' + t.dur + ' дн.) — резерв 0.'));
  } else {
    suggestions.push('План укладывается в срок. Запас: ' + (-deficit) + ' раб. дн. (финиш ' + fmt(addWd(start, Math.max(0, lev.finish - 1))) + ', срок ' + project.deadline + ').');
    if (deficitCpm > 0) suggestions.push('Внимание: без учёта людей расчёт даёт опоздание ' + deficitCpm + ' дн. — проверьте длительности и связи.');
  }
  conflicts.slice(0, 5).forEach((c) => suggestions.push('Пересечение: ' + c.name + ' ' + c.date + ' загружен на ' + c.units.toFixed(2) + ' при ёмкости ' + c.capacity + '.'));
  if (!conflicts.length) suggestions.push('Пересечений по исполнителям нет: работы не конкурируют за одних и тех же людей.');

  const out = Array.from(base.T.values()).map((t) => { const l = lev.placed.get(t.id);
    return { id: t.id, name: t.name, stage: t.stage, stage_ru: STAGES[t.stage] || t.stage,
      duration_days: t.dur, progress: t.progress, es: t.es, ef: t.ef, slack: t.slack, critical: t.slack <= 0,
      lead_time: LEAD.has(t.stage), consumes_people: consume.has(t.id),
      start: fmt(addWd(start, t.es)), end: fmt(addWd(start, Math.max(t.es, t.ef - 1))),
      level_start: fmt(addWd(start, l.es)), level_end: fmt(addWd(start, Math.max(l.es, l.ef - 1))), shift_days: l.es - t.es }; })
    .sort((a, b) => a.es - b.es || String(a.id).localeCompare(String(b.id)));

  return { project, start_date: project.start_date, deadline: project.deadline,
    finish_cpm: fmt(addWd(start, Math.max(0, base.finish - 1))), finish_leveled: fmt(addWd(start, Math.max(0, lev.finish - 1))),
    deficit_days: Math.max(0, deficit), deficit_cpm: Math.max(0, deficitCpm),
    critical_path: critical.map((t) => t.id), tasks: out, conflicts, scenarios, suggestions, explain };
}
module.exports = { plan, cpm, level, addWd, wdBetween, fmt, toDate, LEAD };