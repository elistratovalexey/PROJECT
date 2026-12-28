// Дерево задач: иерархия по parent_id, сворачивание, агрегаты. Ни одна задача не теряется.
const numOf = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
function cmp(a, b) {
  const na = numOf(a.number), nb = numOf(b.number);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  return String(a.name || '').localeCompare(String(b.name || ''), 'ru', { numeric: true });
}
function build(tasks, opts) {
  const group = !!(opts && opts.group);
  let list = (tasks || []).slice();
  const synth = [];
  if (group) {
    const names = Array.from(new Set(list.map((t) => t.subproject).filter(Boolean)));
    if (names.length) {
      names.forEach((n) => synth.push({ id: 'grp:' + n, name: n, subproject: n, parent_id: null, progress: 0, group: true }));
      list = list.map((t) => t.subproject ? Object.assign({}, t, { parent_id: 'grp:' + t.subproject }) : t);
    }
  }
  const map = new Map();
  synth.concat(list).forEach((t) => map.set(t.id, Object.assign({}, t, { children: [] })));
  const roots = [];
  map.forEach((n) => {
    const p = n.parent_id ? map.get(n.parent_id) : null;
    if (p && p.id !== n.id) p.children.push(n); else roots.push(n);
  });
  // разрыв циклов и подъём недостижимых узлов в корень
  const seen = new Set();
  const mark = (n) => { if (seen.has(n.id)) return; seen.add(n.id); n.children.forEach(mark); };
  roots.forEach(mark);
  map.forEach((n) => {
    if (seen.has(n.id)) return;
    const p = n.parent_id ? map.get(n.parent_id) : null;
    if (p) p.children = p.children.filter((c) => c.id !== n.id);
    n.parent_id = null; roots.push(n); mark(n);
  });
  const sortRec = (arr) => { arr.sort(cmp); arr.forEach((n) => sortRec(n.children)); };
  sortRec(roots);
  const agg = (n) => {
    let count = 1, sum = Number(n.progress) || 0, crit = !!n.critical;
    let start = n.level_start || n.start_plan || null, end = n.level_end || n.end_plan || null;
    n.children.forEach((c) => {
      const a = agg(c);
      count += a.count; sum += a.progress * a.count; crit = crit || a.crit;
      if (a.start && (!start || a.start < start)) start = a.start;
      if (a.end && (!end || a.end > end)) end = a.end;
    });
    n.agg = { count, progress: Math.round(sum / count), critical: crit, start, end, kids: n.children.length };
    return n.agg;
  };
  roots.forEach(agg);
  return roots;
}
function flatten(roots, collapsed, query) {
  const q = String(query || '').trim().toLowerCase();
  const hit = (n) => !q || [n.name, n.responsible, n.work_type, n.subproject].some((v) => String(v || '').toLowerCase().includes(q));
  const visible = (n) => hit(n) || n.children.some(visible);
  const out = [];
  const walk = (arr, depth) => {
    if (depth > 40) return;
    arr.forEach((n) => {
      if (q && !visible(n)) return;
      const kids = n.children.length > 0;
      const open = q ? true : !(collapsed && collapsed.has(n.id));
      out.push({ node: n, depth, kids, open });
      if (kids && open) walk(n.children, depth + 1);
    });
  };
  walk(roots, 0);
  return out;
}
function ancestorsOf(tasks, id) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = []; let cur = byId.get(id); let guard = 0;
  while (cur && cur.parent_id && guard++ < 200) { out.push(cur.parent_id); cur = byId.get(cur.parent_id); }
  return out;
}
module.exports = { build, flatten, cmp, ancestorsOf };