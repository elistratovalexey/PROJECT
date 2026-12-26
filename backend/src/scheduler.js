// Планировщик: CPM (критический путь) + выравнивание ресурсов (serial SGS)
// + сценарии "успеть к дедлайну" (overtime / +специалист / crash / fast-track).
const { db, STAGES, ROLES } = require('./db');

const toDate = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const isWork = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
function roll(d) { const x = new Date(d); while (!isWork(x)) x.setUTCDate(x.getUTCDate() + 1); return x; }
function addWd(start, n) { const d = roll(start); let c = 0; while (c < n) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) c++; } return d; }
function wdBetween(a, b) { let c = 0; const d = new Date(a); while (d < b) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) c++; } return c; }

function load(projectId) {
  const project = db.prepare('SELECT * FROM projects WHERE id=?').get(projectId);
  if (!project) throw new Error('Проект не найден: ' + projectId);
  const rows = db.prepare('SELECT * FROM tasks WHERE project_id=?').all(projectId);
  const start = toDate(project.start_date);
  const tasks = rows.map((t) => ({
    id: t.id, name: t.name, stage: t.stage, dur: Math.max(1, t.duration_days),
    prio: project.priority, progress: t.progress,
    nb: t.not_before ? wdBetween(start, toDate(t.not_before)) : 0
  }));
  const ids = new Set(tasks.map((t) => t.id));
  const deps = db.prepare('SELECT * FROM deps').all().filter((d) => ids.has(d.pred_id) && ids.has(d.succ_id));
  const alloc = db.prepare(`SELECT a.task_id, a.resource_id, a.units, r.name, r.role, r.capacity
                            FROM assignments a JOIN resources r ON r.id=a.resource_id`).all()
    .filter((a) => ids.has(a.task_id));
  return { project, tasks, deps, alloc, start };
}

const esFrom = (d, p, t) => {
  const lag = d.lag || 0;
  if (d.type === 'SS') return p.es + lag;
  if (d.type === 'FF') return p.ef + lag - t.dur;
  if (d.type === 'SF') return p.es + lag - t.dur;
  return p.ef + lag;                       // FS
};
const lfFrom = (d, s, t) => {
  const lag = d.lag || 0;
  if (d.type === 'SS') return s.ls - lag + t.dur;
  if (d.type === 'FF') return s.lf - lag;
  if (d.type === 'SF') return s.lf - lag + t.dur;
  return s.ls - lag;                       // FS
};

function cpm(tasks, deps) {
  const T = new Map();
  tasks.forEach((t) => T.set(t.id, { ...t, es: 0, ef: t.dur, ls: 0, lf: 0, slack: 0 }));
  const succ = new Map(), pred = new Map();
  tasks.forEach((t) => { succ.set(t.id, []); pred.set(t.id, []); });
  deps.forEach((d) => { succ.get(d.pred_id).push(d); pred.get(d.succ_id).push(d); });
  const indeg = new Map();
  tasks.forEach((t) => indeg.set(t.id, pred.get(t.id).length));
  const q = tasks.filter((t) => indeg.get(t.id) === 0).map((t) => t.id);
  const order = [];
  while (q.length) {
    const i = q.shift(); order.push(i);
    for (const d of succ.get(i)) {
      indeg.set(d.succ_id, indeg.get(d.succ_id) - 1);
      if (indeg.get(d.succ_id) === 0) q.push(d.succ_id);
    }
  }
  if (order.length !== tasks.length) throw new Error('Цикл в зависимостях задач — планирование невозможно');
  for (const i of order) {
    const t = T.get(i);
    let es = t.nb || 0;
    for (const d of pred.get(i)) es = Math.max(es, esFrom(d, T.get(d.pred_id), t));
    t.es = es; t.ef = es + t.dur;
  }
  const finish = tasks.length ? Math.max(...[...T.values()].map((t) => t.ef)) : 0;
  for (const i of [...order].reverse()) {
    const t = T.get(i);
    let lf = finish;
    for (const d of succ.get(i)) lf = Math.min(lf, lfFrom(d, T.get(d.succ_id), t));
    t.lf = lf; t.ls = lf - t.dur; t.slack = t.ls - t.es;
  }
  return { T, finish };
}

// Выравнивание ресурсов: последовательное размещение задач с проверкой суточной ёмкости
function level(tasks, deps, alloc, caps) {
  const { T } = cpm(tasks, deps);
  const use = new Map();
  const day = (rid, d) => { if (!use.has(rid)) use.set(rid, new Map()); return use.get(rid).get(d) || 0; };
  const add = (rid, d, u) => use.get(rid).set(d, day(rid, d) + u);
  const placed = new Map();
  const queue = [...T.values()].sort((a, b) => (a.es - b.es) || (b.prio - a.prio) || (a.id - b.id));
  for (const t of queue) {
    let es = t.nb || 0;
    for (const d of deps) if (d.succ_id === t.id && placed.has(d.pred_id)) es = Math.max(es, esFrom(d, placed.get(d.pred_id), t));
    const need = alloc.filter((a) => a.task_id === t.id);
    let s = es;
    for (;;) {
      const ok = need.every((a) => {
        const cap = caps.has(a.resource_id) ? caps.get(a.resource_id) : 1;
        for (let d = s; d < s + t.dur; d++) if (day(a.resource_id, d) + a.units > cap + 1e-9) return false;
        return true;
      });
      if (ok) break;
      s++;
    }
    need.forEach((a) => { for (let d = s; d < s + t.dur; d++) add(a.resource_id, d, a.units); });
    placed.set(t.id, { ...t, es: s, ef: s + t.dur });
  }
  const finish = placed.size ? Math.max(...[...placed.values()].map((t) => t.ef)) : 0;
  return { placed, finish };
}

function capsFrom(alloc, scale = 1, extra = null) {
  const base = new Map();
  alloc.forEach((a) => { if (!base.has(a.resource_id)) base.set(a.resource_id, a.capacity); });
  const caps = new Map();
  base.forEach((v, k) => caps.set(k, v * scale));
  if (extra) caps.set(extra.id, (caps.get(extra.id) || 0) + extra.units);
  return caps;
}

// Перегрузки ресурсов по "идеальному" CPM-расписанию
function overloads(T, alloc, start) {
  const busy = new Map();
  for (const a of alloc) {
    const t = T.get(a.task_id); if (!t) continue;
    for (let d = t.es; d < t.ef; d++) {
      const k = a.resource_id + ':' + d;
      const cur = busy.get(k) || { resource_id: a.resource_id, name: a.name, role: a.role, capacity: a.capacity, day: d, units: 0, tasks: [] };
      cur.units += a.units; cur.tasks.push(t.name);
      busy.set(k, cur);
    }
  }
  return [...busy.values()].filter((x) => x.units > x.capacity + 1e-9)
    .map((x) => ({ ...x, date: fmt(addWd(start, x.day)), role_ru: ROLES[x.role] || x.role }));
}

function plan(projectId) {
  const { project, tasks, deps, alloc, start } = load(projectId);
  if (!tasks.length) return {
    project, tasks: [], conflicts: [], scenarios: [], critical_path: [],
    finish_cpm: project.start_date, finish_leveled: project.start_date,
    deadline: project.deadline, deficit_days: 0, suggestions: ['Добавьте задачи в проект']
  };
  const base = cpm(tasks, deps);
  const caps = capsFrom(alloc);
  const lev = level(tasks, deps, alloc, caps);
  const deadlineWd = wdBetween(start, toDate(project.deadline));
  const conflicts = overloads(base.T, alloc, start);

  // "узкое место" — ресурс с наибольшим числом перегруженных дней
  const score = new Map();
  conflicts.forEach((c) => score.set(c.resource_id, (score.get(c.resource_id) || 0) + 1));
  const bottleneckId = [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const bottleneck = alloc.find((a) => a.resource_id === bottleneckId);

  const critical = [...base.T.values()].filter((t) => t.slack <= 0);
  const critIds = new Set(critical.map((t) => t.id));
  const crashTasks = tasks.map((t) => critIds.has(t.id) ? { ...t, dur: Math.max(1, Math.round(t.dur * 0.8)) } : t);
  const ftDeps = deps.map((d) => (d.type === 'FS' && critIds.has(d.pred_id) && critIds.has(d.succ_id))
    ? { ...d, type: 'SS', lag: Math.max(1, Math.ceil(base.T.get(d.pred_id).dur * 0.3)) } : d);

  const scenarios = [
    { key: 'base', title: 'Базовый план (с учётом ресурсов)', finish: lev.finish },
    { key: 'overtime', title: 'Сверхурочные +25% ёмкости', finish: level(tasks, deps, alloc, capsFrom(alloc, 1.25)).finish },
    bottleneck ? { key: 'extra', title: 'Доп. специалист: ' + bottleneck.name, finish: level(tasks, deps, alloc, capsFrom(alloc, 1, { id: bottleneckId, units: 1 })).finish } : null,
    { key: 'crash', title: 'Сжатие критических задач на 20%', finish: level(crashTasks, deps, alloc, caps).finish },
    { key: 'fasttrack', title: 'Fast-track: FS→SS на критическом пути', finish: level(tasks, ftDeps, alloc, caps).finish }
  ].filter(Boolean).map((s) => ({
    ...s,
    finish_date: fmt(addWd(start, Math.max(0, s.finish - 1))),
    gain_days: lev.finish - s.finish,
    meets_deadline: s.finish <= deadlineWd
  }));

  const deficit = lev.finish - deadlineWd;
  const suggestions = [];
  if (deficit > 0) {
    suggestions.push('План выходит за жёсткий срок на ' + deficit + ' раб. дн. (план: ' + fmt(addWd(start, lev.finish - 1)) + ', срок: ' + project.deadline + ').');
    scenarios.filter((s) => s.key !== 'base' && s.gain_days > 0).sort((a, b) => b.gain_days - a.gain_days)
      .forEach((s) => suggestions.push(s.title + ' → выигрыш ' + s.gain_days + ' дн., финиш ' + s.finish_date + (s.meets_deadline ? ' — В СРОК' : ' — всё ещё поздно')));
    const combo = level(crashTasks, ftDeps, alloc, capsFrom(alloc, 1.25, bottleneck ? { id: bottleneckId, units: 1 } : null)).finish;
    suggestions.push('Комбинация всех мер → финиш ' + fmt(addWd(start, Math.max(0, combo - 1))) + (combo <= deadlineWd ? ' — В СРОК' : ' — требуется пересмотр объёма/этапность сдачи'));
    critical.sort((a, b) => b.dur - a.dur).slice(0, 3)
      .forEach((t) => suggestions.push('Критическая задача «' + t.name + '» (' + (STAGES[t.stage] || t.stage) + ', ' + t.dur + ' дн.) — резерв 0, ускорять в первую очередь.'));
  } else {
    suggestions.push('План укладывается в срок. Запас: ' + (-deficit) + ' раб. дн.');
  }
  conflicts.slice(0, 5).forEach((c) => suggestions.push('Пересечение: ' + c.name + ' (' + c.role_ru + ') ' + c.date + ' загружен на ' + c.units.toFixed(2) + ' при ёмкости ' + c.capacity + ' — выровнено в плане, либо передать часть работ.'));

  const out = [...base.T.values()].map((t) => {
    const l = lev.placed.get(t.id);
    return {
      id: t.id, name: t.name, stage: t.stage, stage_ru: STAGES[t.stage] || t.stage,
      duration_days: t.dur, progress: t.progress,
      es: t.es, ef: t.ef, slack: t.slack, critical: t.slack <= 0,
      start: fmt(addWd(start, t.es)), end: fmt(addWd(start, Math.max(t.es, t.ef - 1))),
      level_start: fmt(addWd(start, l.es)), level_end: fmt(addWd(start, Math.max(l.es, l.ef - 1))),
      shift_days: l.es - t.es
    };
  }).sort((a, b) => a.es - b.es || a.id - b.id);

  return {
    project, start_date: project.start_date, deadline: project.deadline,
    finish_cpm: fmt(addWd(start, Math.max(0, base.finish - 1))),
    finish_leveled: fmt(addWd(start, Math.max(0, lev.finish - 1))),
    deficit_days: Math.max(0, deficit), critical_path: critical.map((t) => t.id),
    tasks: out, conflicts, scenarios, suggestions
  };
}

// Пересечения между проектами: суммарная загрузка ресурса по всем проектам
function globalConflicts() {
  const projects = db.prepare('SELECT id FROM projects').all();
  const agg = new Map();
  for (const p of projects) {
    const pl = plan(p.id);
    for (const t of pl.tasks) {
      const as = db.prepare('SELECT a.resource_id, a.units, r.name, r.role, r.capacity FROM assignments a JOIN resources r ON r.id=a.resource_id WHERE a.task_id=?').all(t.id);
      for (const a of as) {
        const d = toDate(t.level_start), end = toDate(t.level_end);
        while (d <= end) {
          if (isWork(d)) {
            const k = a.resource_id + ':' + fmt(d);
            const cur = agg.get(k) || { resource: a.name, role: ROLES[a.role] || a.role, date: fmt(d), capacity: a.capacity, load: 0, items: [] };
            cur.load += a.units; cur.items.push(pl.project.name + ' / ' + t.name);
            agg.set(k, cur);
          }
          d.setUTCDate(d.getUTCDate() + 1);
        }
      }
    }
  }
  return [...agg.values()].filter((x) => x.load > x.capacity + 1e-9).sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = { plan, globalConflicts, cpm, level, load, addWd, wdBetween, fmt, toDate };
