import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as tree from './tree.js';

const call = (m, a) => {
  if (!window.pm) throw new Error('Файл открыт в браузере. Запустите приложение Project Manager.');
  return window.pm.invoke(m, a);
};
const D = 86400000;
const clean = (s) => { const v = String(s == null ? '' : s); const r = v.replace(/^\s*(?:№\s*)?\d+(?:\.\d+)*[.)]?\s+/, '').trim(); return r || v; };
const tidy = (s) => String(s == null ? '' : s).replace(/undefined/g, '—');
const dt = (s) => {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s));
  return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : null;
};
const iso = (d) => d.toISOString().slice(0, 10);
const ru = (s) => { const d = dt(s); return d ? iso(d).split('-').reverse().join('.') : '—'; };
const t0 = (s) => { const d = dt(s); return d ? d.getTime() : NaN; };
const isWork = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
const addW = (s, n) => { const d = dt(s); if (!d) return null; let k = 0; const step = n < 0 ? -1 : 1; while (k < Math.abs(n)) { d.setUTCDate(d.getUTCDate() + step); if (isWork(d)) k++; } return iso(d); };
const diffW = (a, b) => { const x = dt(a), y = dt(b); if (!x || !y) return 0; let n = 0, cur = new Date(x.getTime()); const dir = y > x ? 1 : -1; let g = 0; while (cur.getTime() !== y.getTime() && g++ < 4000) { cur.setUTCDate(cur.getUTCDate() + dir); if (isWork(cur)) n += dir; } return n; };
const initials = (n) => String(n || '?').trim().split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const HUE = { design:'#2f7dff', materials:'#a78bfa', procure_long:'#22d3ee', procure_short:'#38bdf8', manufacturing:'#f7b32b',
  assembly:'#fb923c', testing:'#f472b6', transport:'#94a3b8', installation:'#2fd07a', commissioning:'#4ade80', software:'#c084fc', acceptance:'#facc15' };
const hue = (t) => HUE[t.stage] || '#2f7dff';
const LINKS = [['FS', 'Окончание → начало'], ['SS', 'Начало → начало'], ['FF', 'Окончание → окончание'], ['SF', 'Начало → окончание'], ['NONE', 'Нет связи']];
const linkLabel = (t) => (LINKS.find((x) => x[0] === t) || [t, ''])[1];
const UNITS = ['Календарные дни', 'Рабочие дни', 'Недели'];
const linkId = (l) => (l.raw_id != null ? l.raw_id : Number(String(l.id).replace(/^ln/, '')));
const PLAN_KEYS = ['es', 'ef', 'ls', 'lf', 'slack', 'critical', 'level_start', 'level_end', 'stage_ru'];
const download = (name, text, type) => {
  const url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
const datesOf = (t, mode) => {
  if (!t) return { s: null, e: null };
  if (mode === 'plan') return { s: t.start_plan || null, e: t.end_plan || null };
  if (mode === 'cpm') return { s: t.es || t.level_start || t.start_plan || null, e: t.ef || t.level_end || t.end_plan || null };
  return { s: t.level_start || t.es || t.start_plan || null, e: t.level_end || t.ef || t.end_plan || null };
};

function Gantt({ plan, rows, view, innerRef }) {
  const items = rows.map((r) => ({ r, d: datesOf(r.node, view.mode), p: datesOf(r.node, 'plan') })).filter((x) => x.d.s && x.d.e);
  if (!plan || !items.length) return <div className="empty"><b>Нет задач с датами</b>Укажите «Начало план» и длительность — график построится сам.</div>;
  const all = items.flatMap((x) => [t0(x.d.s), t0(x.d.e), x.p.s ? t0(x.p.s) : NaN, x.p.e ? t0(x.p.e) : NaN]).filter((v) => !isNaN(v));
  const min = Math.min(...all), max = Math.max(...all, t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const dw = view.dayW, rh = view.rowH, L = view.labels ? 226 : 26;
  const W = Math.max(640, L + days * dw + 26), H = items.length * rh + 34;
  const x = (v) => L + ((v - min) / D) * dw;
  const today = new Date().toISOString().slice(0, 10);
  const step = Math.max(7, Math.round(30 / dw) * 7);
  const ticks = []; for (let i = 0; i < days; i += step) ticks.push(i);
  return (
    <div className="gwrap">
      <svg ref={innerRef} width={W} height={H} style={{ display: 'block' }}>
        <rect x="0" y="0" width={W} height={H} fill="#0a0f16" />
        {view.grid && ticks.map((i) => (
          <g key={i}>
            <line x1={L + i * dw} y1="18" x2={L + i * dw} y2={H} stroke="#1c2836" />
            <text x={L + i * dw + 3} y="12" fontSize="9.5" fill="#6f849e">{new Date(min + i * D).toISOString().slice(8, 10)}.{new Date(min + i * D).toISOString().slice(5, 7)}</text>
          </g>
        ))}
        {t0(today) >= min && t0(today) <= max && <line x1={x(t0(today))} y1="16" x2={x(t0(today))} y2={H} stroke="#22d3ee" strokeWidth="1.2" strokeDasharray="3 3" opacity=".85" />}
        <line x1={x(t0(plan.deadline))} y1="16" x2={x(t0(plan.deadline))} y2={H} stroke="#ff4d5e" strokeWidth="1.4" strokeDasharray="6 4" />
        <text x={x(t0(plan.deadline)) - 4} y="12" fontSize="9.5" fill="#ff8a94" textAnchor="end">срок</text>
        {items.map(({ r, d, p }, i) => {
          const t = r.node, y = 22 + i * rh, bh = Math.max(8, rh - 12);
          const a = x(t0(d.s)), b = x(t0(d.e)) + dw, w = Math.max(4, b - a);
          return (
            <g key={t.id}>
              {view.labels && <text x={8 + r.depth * 11} y={y + bh / 2 + 4} fontSize="11" fill={t.critical ? '#ffb3ba' : '#b6c6dc'}>{clean(t.name).slice(0, 27)}</text>}
              {view.ghost && p.s && p.e && view.mode !== 'plan' && (
                <rect x={x(t0(p.s))} y={y + bh - 3} width={Math.max(3, x(t0(p.e)) + dw - x(t0(p.s)))} height="3" rx="1.5" fill="#7f93ad" opacity=".55">
                  <title>План: {ru(p.s)} → {ru(p.e)}</title>
                </rect>
              )}
              <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill={t.critical ? '#ff4d5e' : hue(t)} opacity={t.progress >= 100 ? .5 : .92}>
                <title>{clean(t.name)} · {t.stage_ru || t.stage} · {ru(d.s)} → {ru(d.e)} · резерв {t.slack == null ? '—' : t.slack} дн.</title>
              </rect>
              <rect x={a} y={y} width={w * Math.min(1, (t.progress || 0) / 100)} height={bh} rx={Math.min(5, bh / 2)} fill="#fff" opacity=".22" />
              {t.critical && <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill="none" stroke="#ffd0d5" />}
              {view.labels && w > 34 && <text x={b + 5} y={y + bh / 2 + 4} fontSize="9.5" fill="#7f93ad">{t.duration_days}д</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('plan');
  const [meta, setMeta] = useState({ stages: {}, roles: {}, version: '' });
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ basa_dir: 'BasaProject', sync_user: '', device_name: '', sync_root: 'ProjectManager', sync_interval: '15', sync_mode: 'off' });
  const [secret, setSecret] = useState('');
  const [upd, setUpd] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('tree');
  const [bulk, setBulk] = useState(new Set());
  const [fields, setFields] = useState([]);
  const [nf, setNf] = useState({ key: '', label: '', type: 'text', options: '', width: 120 });
  const [resps, setResps] = useState([]);
  const [respQuery, setRespQuery] = useState('');
  const [respErr, setRespErr] = useState('');
  const [allDays, setAllDays] = useState(false);
  const [modal, setModal] = useState(null);
  const [respForm, setRespForm] = useState({ id: null, name: '', position: '', email: '', phone: '' });
  const [taskForm, setTaskForm] = useState(null);
  const [linkForm, setLinkForm] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [rootDrop, setRootDrop] = useState(false);
  const [sideOpen, setSideOpen] = useState(true);
  const [secs, setSecs] = useState({ dates: true, edit: true, hier: true, deps: true });
  const [calc, setCalc] = useState({ preds: true, notBefore: true, level: false, dur: null });
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [toasts, setToasts] = useState([]);
  const [view, setView] = useState({ dayW: 13, rowH: 26, grid: true, labels: true, ghost: true, critOnly: false, showDone: true, groupSub: false, mode: 'level', accent: '#2f7dff' });
  const searchRef = useRef(null), ganttRef = useRef(null), timers = useRef([]), rowRefs = useRef({});

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const toast = (t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x, { id, ...t }]);
    timers.current.push(setTimeout(() => setToasts((x) => x.filter((i) => i.id !== id)), t.action ? 7000 : 4200));
  };
  const reveal = (id) => {
    setFlash(id);
    timers.current.push(setTimeout(() => setFlash((x) => (x === id ? null : x)), 1500));
    timers.current.push(setTimeout(() => { const el = rowRefs.current[id]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, 80));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { document.documentElement.style.setProperty('--accent', view.accent); }, [view.accent]);
  useEffect(() => {
    const h = (e) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
      if (e.key === 'Escape') { if (modal) setModal(null); else { setSel(null); setEdit(null); } }
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current && searchRef.current.focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); openTask(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [modal, data]);

  const reload = async (id) => { const p = id || pid; if (p) setData(await call('basa.project', { id: p })); };
  const loadResps = async () => {
    try { const r = await call('basa.resp.list'); setResps(r); setRespErr(''); return r; }
    catch (e) { setRespErr(e.message); return null; }
  };

  useEffect(() => { run(async () => {
    setMeta(await call('meta'));
    const st = await call('settings.get'); setCfg(st);
    if (!st.sync_user || !st.has_secret) { setMsg('Укажите логин и пароль внешнего приложения во вкладке «Настройки», затем «Обновить».'); return; }
    try { await call('basa.sync'); } catch (e) { setErr('Автосинхронизация: ' + e.message); }
    const l = await call('basa.refresh'); setProjects(l.projects);
    if (l.projects.length) { const id = l.projects[0].id; setPid(id); setData(await call('basa.project', { id })); await loadResps(); }
  }); }, []);

  useEffect(() => {
    if (!pid) return;
    try { const raw = localStorage.getItem('pm.view.' + pid); if (raw) { const v = JSON.parse(raw); setFilter(v.filter || 'all'); setSort(v.sort || 'tree'); setTab(v.tab || 'plan'); setCollapsed(new Set(v.collapsed || [])); if (v.view) setView((x) => ({ ...x, ...v.view })); } } catch (e) {}
  }, [pid]);
  useEffect(() => { if (pid) try { localStorage.setItem('pm.view.' + pid, JSON.stringify({ filter, sort, tab, collapsed: [...collapsed], view })); } catch (e) {} }, [pid, filter, sort, tab, collapsed, view]);
  useEffect(() => { setCalc({ preds: true, notBefore: true, level: false, dur: null }); }, [sel]);

  const persist = async () => {
    const p = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) p.secret = secret;
    await call('settings.set', p); setCfg(await call('settings.get'));
  };
  const refresh = () => run(async () => {
    await persist();
    const r = await call('basa.refresh'); setProjects(r.projects);
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); await reload(id); await loadResps(); }
    toast({ text: 'База загружена: проектов ' + r.projects.length, tone: 'ok' });
  });
  const doSync = () => run(async () => {
    const r = await call('basa.sync');
    setMsg('Принято из облака: ' + r.ops + ' · конфликтов: ' + r.conflicts + (r.pushed ? ' · ваши правки выгружены' : ' · выгружать нечего'));
    const l = await call('basa.refresh'); setProjects(l.projects);
    const id = pid || (l.projects[0] && l.projects[0].id);
    if (id) { setPid(id); await reload(id); await loadResps(); }
    toast({ text: r.pushed ? 'Синхронизировано, изменения в облаке' : 'Синхронизировано, облако актуально', tone: 'ok' });
  });
  const open = (id) => run(async () => { setPid(id); setSel(null); setEdit(null); setBulk(new Set()); await reload(id); await loadResps(); });

  const plan = data && data.plan, ds = data && data.dataset;
  const allLinks = (ds && (ds.links_all || ds.deps)) || [];
  const activeLinks = allLinks.filter((l) => l.type !== 'NONE');

  const merged = useMemo(() => {
    if (!ds) return [];
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    return ds.tasks.map((t) => { const p = byId.get(t.id) || {}; const o = Object.assign({}, t); PLAN_KEYS.forEach((k) => { if (p[k] !== undefined) o[k] = p[k]; }); return o; });
  }, [ds, plan]);

  const pass = (t) => {
    if (!view.showDone && (t.progress || 0) >= 100) return false;
    if (view.critOnly && !t.critical) return false;
    if (filter === 'crit' && !t.critical) return false;
    if (filter === 'work' && !((t.progress || 0) > 0 && (t.progress || 0) < 100)) return false;
    if (filter === 'done' && (t.progress || 0) < 100) return false;
    if (filter === 'zero' && (t.progress || 0) > 0) return false;
    if (query) { const q = query.toLowerCase(); if (![t.name, t.responsible, t.work_type, t.subproject].some((v) => String(v || '').toLowerCase().includes(q))) return false; }
    return true;
  };

  const treeData = useMemo(() => {
    if (!ds) return { rows: [], hidden: 0 };
    const roots = tree.build(merged, { group: view.groupSub });
    const flatAll = tree.flatten(roots, collapsed, '');
    const present = new Set(flatAll.map((r) => r.node.id));
    const rescued = merged.filter((t) => !present.has(t.id)).map((n) => ({ node: Object.assign({}, n, { children: [], agg: { kids: 0, count: 1, progress: n.progress || 0 } }), depth: 0, kids: false, open: false, rescued: true }));
    let base;
    if (sort === 'tree') base = flatAll.concat(rescued);
    else {
      const arr = merged.slice();
      const cmp = {
        start: (a, b) => String(datesOf(a, view.mode).s || '9').localeCompare(String(datesOf(b, view.mode).s || '9')),
        slack: (a, b) => (a.slack == null ? 9999 : a.slack) - (b.slack == null ? 9999 : b.slack),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0),
        name: (a, b) => clean(a.name).localeCompare(clean(b.name), 'ru')
      }[sort];
      arr.sort(cmp);
      base = arr.map((n) => ({ node: n, depth: 0, kids: false, open: false }));
    }
    const shown = base.filter((r) => r.kids || pass(r.node) || r.rescued);
    return { rows: shown, hidden: Math.max(0, merged.length - shown.filter((r) => !r.kids).length) };
  }, [ds, merged, collapsed, query, filter, sort, view.showDone, view.critOnly, view.mode, view.groupSub]);

  const rows = treeData.rows;
  const selNode = useMemo(() => merged.find((t) => t.id === sel) || null, [merged, sel]);
  const byNumber = (n) => merged.find((t) => String(t.number) === String(n));
  const parentOf = (t) => (t && t.parent_id ? merged.find((x) => x.id === t.parent_id) || null : null);
  const descendants = (id) => { const out = new Set(); const walk = (x) => merged.filter((t) => t.parent_id === x).forEach((c) => { if (!out.has(c.id)) { out.add(c.id); walk(c.id); } }); walk(id); return out; };
  const toggle = (id) => { const c = new Set(collapsed); c.has(id) ? c.delete(id) : c.add(id); setCollapsed(c); };
  const secToggle = (k) => setSecs((s) => ({ ...s, [k]: !s[k] }));
  const expandPath = (id) => setCollapsed((c) => { const n = new Set(c); tree.ancestorsOf(merged, id).forEach((a) => n.delete(a)); return n; });
  const showEverything = () => { setFilter('all'); setQuery(''); setSort('tree'); setCollapsed(new Set()); setView((v) => ({ ...v, showDone: true, critOnly: false })); toast({ text: 'Показаны все задачи проекта', tone: 'ok' }); };

  const overload = useMemo(() => {
    if (!plan) return [];
    if (plan.overload && plan.overload.length) return plan.overload;
    const per = new Map();
    (plan.conflicts || []).forEach((c) => {
      const k = tidy(c.name || c.resource || '—');
      const cur = per.get(k) || { name: k, days: 0, max: 0, capacity: c.capacity || 1, first: c.date, last: c.date, tasks: new Set() };
      cur.days++; cur.max = Math.max(cur.max, Number(c.units) || 0);
      if (c.date && (!cur.first || c.date < cur.first)) cur.first = c.date;
      if (c.date && (!cur.last || c.date > cur.last)) cur.last = c.date;
      (Array.isArray(c.tasks) ? c.tasks : []).forEach((t) => cur.tasks.add(t));
      per.set(k, cur);
    });
    return Array.from(per.values()).map((x) => ({ ...x, tasks: Array.from(x.tasks) })).sort((a, b) => b.days - a.days);
  }, [plan]);

  const breakdown = useMemo(() => {
    if (!selNode || !plan) return null;
    const dur = Number(calc.dur != null ? calc.dur : (selNode.duration_days || 1)) || 1;
    const planStart = selNode.start_plan || plan.start_date;
    const preds = activeLinks.filter((l) => l.succ_id === selNode.id).map((l) => {
      const p = merged.find((t) => t.id === l.pred_id);
      const pd = datesOf(p, calc.level ? 'level' : 'cpm');
      let limit = null, rule = '';
      if (p && pd.s && pd.e) {
        if (l.type === 'FS') { limit = addW(pd.e, (l.lag || 0) + 1); rule = 'финиш ' + ru(pd.e) + ' + ' + (l.lag || 0) + ' дн. + 1 раб. день'; }
        else if (l.type === 'SS') { limit = addW(pd.s, l.lag || 0); rule = 'старт ' + ru(pd.s) + ' + ' + (l.lag || 0) + ' дн.'; }
        else if (l.type === 'FF') { limit = addW(pd.e, (l.lag || 0) - dur); rule = 'финиш ' + ru(pd.e) + ' + ' + (l.lag || 0) + ' − ' + dur + ' дн.'; }
        else if (l.type === 'SF') { limit = addW(pd.s, (l.lag || 0) - dur); rule = 'старт ' + ru(pd.s) + ' + ' + (l.lag || 0) + ' − ' + dur + ' дн.'; }
      }
      return { l, p, limit, rule };
    });
    const cands = [];
    if (calc.notBefore && planStart) cands.push({ v: planStart, why: 'плановое начало' });
    if (calc.preds) preds.forEach((x) => { if (x.limit) cands.push({ v: x.limit, why: 'после «' + clean(x.p ? x.p.name : x.l.dep_name) + '» (' + x.l.type + ')' }); });
    if (!cands.length && plan.start_date) cands.push({ v: plan.start_date, why: 'старт проекта' });
    let es = null, driver = null;
    cands.forEach((c) => { if (!es || t0(c.v) > t0(es)) { es = c.v; driver = c; } });
    return { dur, planStart, preds, es, ef: es ? addW(es, dur) : null, driver, levShift: (selNode.level_start && selNode.es) ? diffW(selNode.es, selNode.level_start) : 0 };
  }, [selNode, plan, merged, activeLinks, calc]);

  const openTask = (parent) => {
    const p = parent ? byNumber(parent.number) : null;
    setTaskForm({ name: '', work_type: (p && p.work_type) || '', subproject: (p && p.subproject) || '', responsible: (p && p.responsible) || '',
      parent: p ? String(p.number) : '', start_plan: p && p.end_plan ? ru(p.end_plan) : iso(new Date()).split('-').reverse().join('.'),
      duration_qty: 5, duration_unit: 'Рабочие дни', status: 'Не начато', progress: 0, depends_on: p ? String(p.number) : '', link_type: 'FS', lag: 0 });
    setModal('task');
  };
  const createTask = () => run(async () => {
    const f = taskForm;
    if (!String(f.name || '').trim()) throw new Error('Укажите наименование задачи');
    const parent = f.parent ? byNumber(f.parent) : null;
    const r = await call('basa.create', { project: pid, data: {
      name: f.name.trim(), work_type: f.work_type, subproject: f.subproject, responsible: f.responsible,
      parent_id: parent ? Number(String(parent.id).replace(/^pf/, '')) : 0,
      start_plan: f.start_plan, duration_qty: Number(f.duration_qty) || 1, duration_unit: f.duration_unit,
      status: f.status, progress: Number(f.progress) || 0,
      depends_on: f.depends_on ? Number(f.depends_on) : 0, link_type: f.link_type, lag: Number(f.lag) || 0 } });
    setModal(null); setTaskForm(null);
    const fresh = await call('basa.project', { id: pid }); setData(fresh); await loadResps();
    const t = fresh.dataset.tasks.find((x) => String(x.number) === String(r.number));
    if (t) { setSel(t.id); expandPath(t.id); reveal(t.id); }
    toast({ text: 'Задача №' + r.number + ' создана. Не забудьте синхронизировать.', tone: 'ok' });
  });
  const startEdit = () => setEdit({ number: selNode.number, patch: {
    name: clean(selNode.raw_name || selNode.name), responsible: selNode.responsible || '', status: selNode.status || '',
    progress: selNode.progress || 0, start_plan: selNode.start_plan ? ru(selNode.start_plan) : '', duration_qty: selNode.duration_days || 1, duration_unit: 'Рабочие дни' } });
  const saveWork = () => run(async () => {
    const num = edit.number, patch = edit.patch;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => String(t.number) === String(num) ? { ...t, ...patch } : t) } }));
    setEdit(null);
    await call('basa.update', { project: pid, number: num, patch });
    await reload(); await loadResps(); reveal(sel);
    toast({ text: 'Задача сохранена. Нажмите «Синхронизировать».', tone: 'ok' });
  });
  const delWork = () => {
    const node = selNode, snapshot = data;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.filter((t) => t.id !== node.id) } }));
    setSel(null); setEdit(null);
    const h = setTimeout(async () => { try { await call('basa.delete', { project: pid, number: node.number }); await reload(); } catch (e) { setData(snapshot); setErr(e.message); } }, 6500);
    timers.current.push(h);
    toast({ text: 'Удалено: ' + clean(node.name), tone: 'warn', action: { label: 'Отменить', fn: () => { clearTimeout(h); setData(snapshot); toast({ text: 'Удаление отменено', tone: 'ok' }); } } });
  };
  const reparent = (srcId, targetId) => run(async () => {
    const src = merged.find((t) => t.id === srcId);
    if (!src) throw new Error('Задача не найдена');
    const target = targetId ? merged.find((t) => t.id === targetId) : null;
    if (targetId && !target) throw new Error('Не найдена задача-родитель');
    if (target && (target.id === src.id || descendants(src.id).has(target.id))) throw new Error('Нельзя вложить задачу в её же потомка');
    const prev = parentOf(src);
    if ((prev ? prev.id : null) === (target ? target.id : null)) { reveal(src.id); toast({ text: target ? 'Задача уже входит в «' + clean(target.name) + '»' : 'Задача уже корневая' }); return; }
    const prevNum = prev ? prev.number : '';
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => t.id === src.id ? { ...t, parent_id: target ? target.id : null } : t) } }));
    try { await call('basa.parent', { project: pid, number: src.number, parent: target ? target.number : '' }); }
    catch (e) { setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => t.id === src.id ? { ...t, parent_id: prev ? prev.id : null } : t) } })); throw e; }
    await reload(); setSel(src.id); expandPath(src.id); reveal(src.id);
    toast({ text: target ? '«' + clean(src.name) + '» → в «' + clean(target.name) + '»' : '«' + clean(src.name) + '» → корневая задача', tone: 'ok',
      action: { label: 'Отменить', fn: () => run(async () => { await call('basa.parent', { project: pid, number: src.number, parent: prevNum }); await reload(); expandPath(src.id); reveal(src.id); }) } });
  });
  const openLink = (n) => { setLinkForm({ number: String(n || (selNode ? selNode.number : '')), depends: '', type: 'FS', lag: 0 }); setModal('link'); };
  const addLink = () => run(async () => {
    const f = linkForm;
    if (!f.number || !f.depends) throw new Error('Выберите обе задачи');
    if (String(f.number) === String(f.depends)) throw new Error('Задача не может зависеть от самой себя');
    await call('basa.link.add', { project: pid, number: Number(f.number), depends: Number(f.depends), type: f.type, lag: Number(f.lag) || 0 });
    setModal(null); setLinkForm(null); await reload();
    toast({ text: f.type === 'NONE' ? 'Связь «Нет связи» сохранена — на расчёт не влияет' : 'Зависимость добавлена: ' + f.type, tone: 'ok' });
  });
  const delLink = (l) => run(async () => {
    await call('basa.link.del', { id: linkId(l) }); await reload();
    toast({ text: 'Связь удалена', tone: 'warn', action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.link.add', { project: pid, number: l.work_number, depends: l.dep_number, type: l.type, lag: l.lag }); await reload(); }) } });
  });
  const bulkDone = () => run(async () => {
    const ids = [...bulk]; if (!ids.length) return;
    const snapshot = data;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => ids.includes(t.id) ? { ...t, progress: 100, status: 'Выполнено' } : t) } }));
    setBulk(new Set());
    try {
      for (const id of ids) { const t = ds.tasks.find((x) => x.id === id); if (t) await call('basa.update', { project: pid, number: t.number, patch: { progress: 100, status: 'Выполнено' } }); }
      await reload(); toast({ text: 'Отмечено выполненных: ' + ids.length, tone: 'ok' });
    } catch (e) { setData(snapshot); setErr(e.message); }
  });

  const saveResp = () => run(async () => {
    const f = respForm;
    if (!String(f.name || '').trim()) throw new Error('Укажите ФИО');
    if (f.id) {
      const r = await call('basa.resp.update', { id: f.id, patch: { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone } });
      if (r && r.renamed) await reload();
    } else await call('basa.resp.add', { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone });
    setRespForm({ id: null, name: '', position: '', email: '', phone: '' });
    await loadResps();
    toast({ text: f.id ? 'Ответственный обновлён' : 'Ответственный добавлен в справочник', tone: 'ok' });
  });
  const delResp = (r) => run(async () => {
    const res = await call('basa.resp.del', { id: r.id });
    await loadResps();
    if (respForm.id === r.id) setRespForm({ id: null, name: '', position: '', email: '', phone: '' });
    toast({ text: 'Удалён: ' + r.name + (res && res.used ? ' (в задачах остался назначенным)' : ''), tone: 'warn',
      action: { label: 'Вернуть', fn: () => run(async () => { const row = (res && res.row) || r; await call('basa.resp.add', row); await loadResps(); }) } });
  });
  const importResp = () => run(async () => {
    const r = await call('basa.resp.import');
    await loadResps();
    toast({ text: r.added ? 'Импортировано из задач: ' + r.added : 'Все исполнители задач уже в справочнике', tone: 'ok' });
  });

  const loadFields = () => run(async () => setFields(await call('basa.fields')));
  const addField = () => run(async () => { await call('basa.field.add', nf); setNf({ key: '', label: '', type: 'text', options: '', width: 120 }); await loadFields(); await reload(); toast({ text: 'Поле создано', tone: 'ok' }); });
  const hideField = (id) => run(async () => { await call('basa.field.hide', { id }); await loadFields(); toast({ text: 'Поле скрыто', tone: 'warn' }); });
  const checkUpdate = () => run(async () => setUpd(await call('update.check')));
  const installUpdate = () => run(async () => { const r = await call('update.install', upd); toast({ text: r.message, tone: 'ok' }); });
  const exportCsv = () => {
    if (!ds) return;
    const head = '№;Задача;Вид;Подпроект;Ответственный;План начало;План конец;Расчёт начало;Расчёт конец;Дни;Готовность;Статус;Резерв;Входит в';
    const body = rows.filter((r) => !r.kids).map(({ node: t }) => {
      const p = parentOf(t); const d = datesOf(t, view.mode);
      return [t.number, clean(t.name), t.work_type || '', t.subproject || '', t.responsible || '', ru(t.start_plan), ru(t.end_plan), ru(d.s), ru(d.e), t.duration_days || '', t.progress || 0, t.status || '', t.slack == null ? '' : t.slack, p ? clean(p.name) : ''].join(';');
    });
    download('works.csv', '\ufeff' + [head, ...body].join('\n'), 'text/csv;charset=utf-8');
    toast({ text: 'Выгружено строк: ' + body.length, tone: 'ok' });
  };
  const exportSvg = () => { if (!ganttRef.current) return; download('gantt.svg', new XMLSerializer().serializeToString(ganttRef.current), 'image/svg+xml'); toast({ text: 'Диаграмма сохранена', tone: 'ok' }); };
  const resetView = () => { setView({ dayW: 13, rowH: 26, grid: true, labels: true, ghost: true, critOnly: false, showDone: true, groupSub: false, mode: 'level', accent: '#2f7dff' }); setFilter('all'); setSort('tree'); setQuery(''); setCollapsed(new Set()); toast({ text: 'Вид сброшен' }); };

  const stats = useMemo(() => {
    const t = (plan && plan.tasks) || [];
    const done = t.filter((x) => (x.progress || 0) >= 100).length;
    const avg = t.length ? Math.round(t.reduce((a, b) => a + (b.progress || 0), 0) / t.length) : 0;
    return { total: t.length, done, avg, crit: ((plan && plan.critical_path) || []).length, conflicts: ((plan && plan.conflicts) || []).length };
  }, [plan]);
  const uniq = (k) => Array.from(new Set(merged.map((t) => t[k]).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'ru'));
  const respNames = Array.from(new Set([...resps.map((r) => r.name), ...merged.map((t) => t.responsible).filter(Boolean)])).sort((a, b) => String(a).localeCompare(String(b), 'ru'));
  const shownResps = resps.filter((r) => !respQuery || [r.name, r.position, r.email, r.phone].some((v) => String(v || '').toLowerCase().includes(respQuery.toLowerCase())));
  const dayRows = (plan && plan.conflicts) || [];

  const Sw = ({ on, set, children }) => (
    <span className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} tabIndex={0} onClick={() => set(!on)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(!on); } }}><i />{children}</span>
  );
  const RespCombo = ({ value, onChange }) => (
    <div className="combo">
      <select className="inp" value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">— не назначен —</option>
        {respNames.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <button className="btn icon cyan" title="Справочник ответственных" onClick={() => { setRespForm({ id: null, name: '', position: '', email: '', phone: '' }); setModal('resp'); }}>＋</button>
    </div>
  );
  const Sec = ({ id, title, count, children }) => (
    <div className="sec">
      <button className={'sec-h' + (secs[id] ? ' open' : '')} onClick={() => secToggle(id)} aria-expanded={!!secs[id]}>
        <span className="ar">▶</span>{title}{count != null && <span className="cnt">{count}</span>}
      </button>
      {secs[id] && <div className="sec-b">{children}</div>}
    </div>
  );
  const RespEditor = () => (
    <>
      <div className="two">
        <div className="fld"><label>ФИО</label><input className="inp" value={respForm.name} onChange={(e) => setRespForm({ ...respForm, name: e.target.value })} placeholder="Коваль В.К." /></div>
        <div className="fld"><label>Должность</label><input className="inp" value={respForm.position} onChange={(e) => setRespForm({ ...respForm, position: e.target.value })} placeholder="Конструктор" /></div>
        <div className="fld"><label>E-mail</label><input className="inp" value={respForm.email} onChange={(e) => setRespForm({ ...respForm, email: e.target.value })} placeholder="name@mail.ru" /></div>
        <div className="fld"><label>Телефон</label><input className="inp" value={respForm.phone} onChange={(e) => setRespForm({ ...respForm, phone: e.target.value })} placeholder="+7 ..." /></div>
      </div>
      <div className="drow">
        <button className="btn primary" onClick={saveResp} disabled={busy}>{respForm.id ? 'Сохранить изменения' : 'Добавить в справочник'}</button>
        {respForm.id && <button className="btn" onClick={() => setRespForm({ id: null, name: '', position: '', email: '', phone: '' })}>Новая запись</button>}
        <button className="btn" onClick={importResp} disabled={busy}>Импорт из задач</button>
      </div>
    </>
  );

  return (
    <div className="app">
      <header className="hdr">
        <div className="brand"><span className="mark" /><div><b>PROJECT<span>MANAGER</span></b><i>v{meta.version || '—'} · производственное планирование</i></div></div>
        <div className="proj">
          <select className="sel" value={pid} onChange={(e) => open(e.target.value)}>
            {!projects.length && <option value="">— проекты не загружены —</option>}
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn sm" onClick={() => setSideOpen(!sideOpen)}>{sideOpen ? '◀ Дерево' : '▶ Дерево'}</button>
          <button className="btn sm green" onClick={() => openTask()} disabled={!ds} title="Новая задача (Ctrl+N)">＋ Задача</button>
        </div>
        <div className="acts">
          <button className="btn" onClick={refresh} disabled={busy}>Обновить</button>
          <button className={'btn primary' + (busy ? ' busy' : '')} onClick={doSync} disabled={busy}>Синхронизировать</button>
          <button className="btn" onClick={checkUpdate} disabled={busy}>Обновление</button>
        </div>
      </header>

      <div className="strip">
        <div className="tabs">
          {[['plan', 'План'], ['works', 'Задачи'], ['links', 'Связи'], ['people', 'Люди'], ['fields', 'Поля'], ['settings', 'Настройки']].map(([k, t]) => (
            <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); if (k === 'fields' && !fields.length) loadFields(); if (k === 'people') loadResps(); }}>{t}</button>
          ))}
        </div>
        <div className="search"><span style={{ color: '#7f93ad', fontSize: 12 }}>⌕</span>
          <input ref={searchRef} placeholder="Поиск задачи  ( / )" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select className="mini" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="tree">Дерево</option><option value="start">По дате</option><option value="slack">По резерву</option><option value="progress">По готовности</option><option value="name">По алфавиту</option>
        </select>
        <select className="mini" value={view.mode} onChange={(e) => setView({ ...view, mode: e.target.value })}>
          <option value="level">Даты: с людьми</option><option value="cpm">Даты: CPM</option><option value="plan">Даты: план</option>
        </select>
        <div className="tool"><label>Масштаб</label><input type="range" min="6" max="34" value={view.dayW} onChange={(e) => setView({ ...view, dayW: +e.target.value })} /><span className="val">{view.dayW}</span></div>
        <div className="tool"><label>Строки</label><input type="range" min="18" max="42" value={view.rowH} onChange={(e) => setView({ ...view, rowH: +e.target.value })} /><span className="val">{view.rowH}</span></div>
        <div className="tool"><Sw on={view.grid} set={(v) => setView({ ...view, grid: v })}>Сетка</Sw></div>
        <div className="tool"><Sw on={view.labels} set={(v) => setView({ ...view, labels: v })}>Подписи</Sw></div>
        <div className="tool"><Sw on={view.ghost} set={(v) => setView({ ...view, ghost: v })}>План-подложка</Sw></div>
        <div className="tool"><Sw on={view.groupSub} set={(v) => setView({ ...view, groupSub: v })}>Группы</Sw></div>
        <div className="tool"><Sw on={view.critOnly} set={(v) => setView({ ...view, critOnly: v })}>Критические</Sw></div>
        <div className="tool"><Sw on={view.showDone} set={(v) => setView({ ...view, showDone: v })}>Выполненные</Sw></div>
        <div className="tool"><label>Акцент</label><input type="color" value={view.accent} onChange={(e) => setView({ ...view, accent: e.target.value })} /></div>
        <button className="btn sm" onClick={resetView}>Сброс</button>
        <button className="btn sm" onClick={exportCsv}>CSV</button>
        <button className="btn sm" onClick={exportSvg}>SVG</button>
      </div>

      <div className="body">
        <aside className={'side' + (sideOpen ? '' : ' hide')}>
          <div className="side-h">
            <div className="side-t"><b>Дерево задач</b><button className="btn sm green" onClick={() => openTask()} disabled={!ds}>＋ Задача</button></div>
            <div className="chips">
              {[['all', 'Все'], ['crit', 'Критические'], ['work', 'В работе'], ['done', 'Готово'], ['zero', 'Не начаты']].map(([k, t]) => (
                <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{t}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn sm" onClick={() => setCollapsed(new Set())}>Развернуть</button>
              <button className="btn sm" onClick={() => setCollapsed(new Set((ds ? ds.tasks : []).map((t) => t.id)))}>Свернуть</button>
            </div>
            {treeData.hidden > 0 && <div className="hidden-note">Скрыто фильтрами: {treeData.hidden}<button onClick={showEverything}>Показать все</button></div>}
            <div className="muted">Перетащите задачу на другую — станет подзадачей; в нижнюю полосу — корневой.</div>
          </div>
          <div className="tree">
            {!ds && <div className="muted" style={{ padding: 12 }}>Загрузите базу и выберите проект.</div>}
            {rows.map(({ node, depth, kids, open, rescued }, i) => {
              const pct = node.agg && node.agg.kids ? node.agg.progress : (node.progress || 0);
              const color = node.critical ? '#ff4d5e' : pct >= 100 ? '#2fd07a' : hue(node);
              const depCount = activeLinks.filter((l) => l.succ_id === node.id).length;
              const par = parentOf(node);
              return (
                <div key={node.id} draggable ref={(el) => { if (el) rowRefs.current[node.id] = el; }}
                  className={'row' + (sel === node.id ? ' on' : '') + (kids ? ' grp' : '') + (dragOver === node.id ? ' drop' : '') + (dragId === node.id ? ' drag' : '') + (flash === node.id ? ' flash' : '') + (rescued ? ' rescued' : '')}
                  style={{ paddingLeft: 8 + depth * 13, animationDelay: Math.min(i * 10, 240) + 'ms' }}
                  title={clean(node.name) + (par ? ' · входит в «' + clean(par.name) + '»' : ' · корневая задача')}
                  onClick={() => { setSel(node.id); setEdit(null); }}
                  onDragStart={(e) => { setDragId(node.id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', node.id); } catch (x) {} }}
                  onDragEnd={() => { setDragId(null); setDragOver(null); }}
                  onDragOver={(e) => { if (dragId && dragId !== node.id) { e.preventDefault(); setDragOver(node.id); } }}
                  onDragLeave={() => setDragOver((x) => (x === node.id ? null : x))}
                  onDrop={(e) => { e.preventDefault(); const src = dragId; setDragId(null); setDragOver(null); if (src && src !== node.id) reparent(src, node.id); }}>
                  {kids ? <button className="tog" onClick={(e) => { e.stopPropagation(); toggle(node.id); }}>{open ? '−' : '+'}</button> : <span className="tog leaf">·</span>}
                  <span className="dot" style={{ background: color, color }} />
                  <span className="nm">{clean(node.name)}</span>
                  {depCount > 0 && <span className="lnk" title={'Зависимостей: ' + depCount}>⇄{depCount}</span>}
                  <span className="pct">{pct}%</span>
                  <span className="bar"><i style={{ width: pct + '%' }} /></span>
                </div>
              );
            })}
          </div>
          <div className={'side-f' + (rootDrop ? ' drop' : '')}
            onDragOver={(e) => { if (dragId) { e.preventDefault(); setRootDrop(true); } }}
            onDragLeave={() => setRootDrop(false)}
            onDrop={(e) => { e.preventDefault(); const src = dragId; setDragId(null); setRootDrop(false); if (src) reparent(src, null); }}>
            <span>Задач: {ds ? ds.tasks.length : 0} · показано: {rows.filter((r) => !r.kids).length}</span><span className="muted">сюда — в корень</span>
          </div>
        </aside>

        <main className="main">
          {err && <div className="ribbon err">Ошибка: {err}<button className="x" onClick={() => setErr('')}>×</button></div>}
          {msg && <div className="ribbon ok">{msg}<button className="x" onClick={() => setMsg('')}>×</button></div>}
          {upd && (
            <div className="ribbon warn">Обновление: установлено {upd.current}, в релизе {upd.version} — {upd.has_update ? 'доступна новая версия' : 'версия актуальна'}
              {upd.has_update && <button className="btn sm cyan" style={{ marginLeft: 10 }} onClick={installUpdate}>Скачать</button>}
              <button className="x" onClick={() => setUpd(null)}>×</button></div>
          )}

          {tab === 'plan' && (plan ? (
            <>
              <div className="kpis">
                <div className="kpi" style={{ '--k': '#2f7dff' }}><u>Финиш с людьми</u><b>{ru(plan.finish_leveled)}</b><s>CPM: {ru(plan.finish_cpm)}</s>
                  <div className="spark">{[6, 9, 12, 8, 14, 11, 16, 10].map((h, i) => <i key={i} style={{ height: h + 'px' }} />)}</div></div>
                <div className="kpi" style={{ '--k': plan.deficit_days > 0 ? '#ff4d5e' : '#2fd07a' }}><u>Срок проекта</u><b>{ru(plan.deadline)}</b>
                  <s style={{ color: plan.deficit_days > 0 ? '#ffb3ba' : '#a9f0cb' }}>{plan.deficit_days > 0 ? 'опоздание ' + plan.deficit_days + ' дн.' : 'в срок'}</s></div>
                <div className="kpi" style={{ '--k': '#22d3ee' }}><u>Готовность</u><b>{stats.avg}%</b><s>{stats.done} из {stats.total} завершено</s>
                  <div className="prog" style={{ marginTop: 8 }}><i style={{ width: stats.avg + '%' }} /></div></div>
                <div className="kpi" style={{ '--k': '#f7b32b' }}><u>Критический путь</u><b>{stats.crit}</b><s>задач без резерва</s></div>
                <div className="kpi" style={{ '--k': '#a78bfa' }}><u>Перегрузки людей</u><b>{overload.length}</b><s>{stats.conflicts} дней с перегрузкой</s></div>
              </div>
              <div className="card">
                <h3>Диаграмма Ганта · {view.mode === 'plan' ? 'плановые даты' : view.mode === 'cpm' ? 'расчёт CPM' : 'с учётом людей'}
                  <span className="sp"><button className="btn sm" onClick={() => openTask()}>＋ Задача</button><button className="btn sm" onClick={() => openLink()}>＋ Зависимость</button></span></h3>
                <div className="legend">
                  {Object.entries(meta.stages || {}).map(([k, v]) => <span key={k}><i style={{ background: HUE[k] || '#2f7dff' }} />{v}</span>)}
                  <span><i style={{ background: '#ff4d5e' }} />критический путь</span><span><i style={{ background: '#22d3ee' }} />сегодня</span>
                  <span><i style={{ background: '#7f93ad' }} />плановые сроки</span>
                </div>
                <Gantt plan={plan} rows={rows} view={view} innerRef={ganttRef} />
              </div>
              <div className="grid2">
                <div className="card"><h3>Сценарии «успеть в срок»</h3>
                  <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш</th><th>Итог</th></tr></thead><tbody>
                    {(plan.scenarios || []).map((x) => <tr key={x.key}><td>{tidy(x.title)}</td><td>{ru(x.finish_date)}</td><td>−{x.gain_days} дн.</td>
                      <td><span className={'tag ' + (x.meets_deadline ? 'done' : 'crit')}>{x.meets_deadline ? 'в срок' : 'не успеть'}</span></td></tr>)}
                  </tbody></table>
                </div>
                <div className="card"><h3>Рекомендации</h3>
                  <ul className="list">{(plan.suggestions || []).map((x, i) => <li key={i}>{tidy(x)}</li>)}</ul>
                  <p className="muted">Источник: {ds ? ds.source : '—'}</p>
                </div>
              </div>
            </>
          ) : <div className="empty"><b>Проект не выбран</b>Нажмите «Обновить», чтобы загрузить базу из облака Mail.</div>)}

          {tab === 'works' && ds && (
            <>
              {bulk.size > 0 && <div className="bulk">Выбрано: {bulk.size}
                <button className="btn sm cyan" onClick={bulkDone}>Отметить выполненными</button>
                <button className="btn sm" onClick={() => setBulk(new Set())}>Снять выделение</button></div>}
              <div className="card"><h3>Задачи проекта<span className="sp"><button className="btn sm" onClick={showEverything}>Показать все</button><button className="btn sm green" onClick={() => openTask()}>＋ Задача</button></span></h3>
                <div style={{ maxHeight: '58vh', overflow: 'auto' }}>
                  <table><thead><tr>
                    <th style={{ width: 30 }}><input type="checkbox" checked={bulk.size > 0 && bulk.size === rows.filter((r) => !r.kids).length}
                      onChange={(e) => setBulk(e.target.checked ? new Set(rows.filter((r) => !r.kids).map((r) => r.node.id)) : new Set())} /></th>
                    <th>Задача</th><th>Входит в</th><th>План</th><th>Расчёт</th><th>Дни</th><th>Готовность</th><th>Ответственный</th><th>Резерв</th>
                  </tr></thead><tbody>
                    {rows.filter((r) => !r.kids).map(({ node: t }) => {
                      const p = parentOf(t); const d = datesOf(t, view.mode);
                      return (
                        <tr key={t.id} className={sel === t.id ? 'on' : ''} onClick={() => { setSel(t.id); setEdit(null); expandPath(t.id); reveal(t.id); }} style={{ cursor: 'pointer' }}>
                          <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={bulk.has(t.id)}
                            onChange={(e) => { const c = new Set(bulk); e.target.checked ? c.add(t.id) : c.delete(t.id); setBulk(c); }} /></td>
                          <td style={{ color: '#e9f0fa' }}>{clean(t.name)}</td>
                          <td className="muted">{p ? clean(p.name) : <span className="tag root">корневая</span>}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{ru(t.start_plan)} → {ru(t.end_plan)}</td>
                          <td style={{ whiteSpace: 'nowrap', color: '#bcd6ff' }}>{ru(d.s)} → {ru(d.e)}</td>
                          <td>{t.duration_days || '—'}</td>
                          <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="prog"><i style={{ width: (t.progress || 0) + '%' }} /></div><span className="muted">{t.progress || 0}%</span></div></td>
                          <td>{t.responsible || '—'}</td>
                          <td><span className={'tag ' + (t.critical ? 'crit' : '')}>{t.slack == null ? '—' : t.slack + ' дн.'}</span></td>
                        </tr>
                      );
                    })}
                  </tbody></table>
                </div>
              </div>
            </>
          )}

          {tab === 'links' && ds && (
            <>
              <div className="hint"><b>Типы связей.</b> FS — преемник стартует после финиша предшественника. SS — старт к старту, FF — финиш к финишу, SF — старт после финиша. <b>Нет связи</b> — запись хранится, но на расчёт не влияет. Иерархия только группирует дерево.</div>
              <div className="card"><h3>Связи проекта<span className="sp"><button className="btn sm cyan" onClick={() => openLink()}>＋ Зависимость</button></span></h3>
                {allLinks.length ? (
                  <table><thead><tr><th>Задача (преемник)</th><th>Тип</th><th>Зависит от</th><th>Лаг</th><th>Влияние</th><th></th></tr></thead><tbody>
                    {allLinks.map((l) => (
                      <tr key={l.id}>
                        <td style={{ color: '#e9f0fa' }}>{clean(l.work_name)}</td>
                        <td><span className={'tag ' + String(l.type).toLowerCase()}>{l.type} · {linkLabel(l.type)}</span></td>
                        <td>{clean(l.dep_name)}</td><td>{l.lag || 0} дн.</td>
                        <td>{l.type === 'NONE' ? <span className="tag none">не влияет</span> : <span className="tag done">сдвигает даты</span>}</td>
                        <td><button className="btn sm danger" onClick={() => delLink(l)}>Удалить</button></td>
                      </tr>
                    ))}
                  </tbody></table>
                ) : <div className="empty"><b>Связей пока нет</b>Свяжите «Производство» с «Проектированием» по FS — план начнёт считаться по цепочке.</div>}
              </div>
            </>
          )}

          {tab === 'people' && (
            <>
              <div className="ribbon info">
                Справочник читается из таблицы <b style={{ margin: '0 4px' }}>responsibles</b> общей базы «{cfg.basa_dir}» — той же, что использует «Управление проектами».
                <span className="sp">
                  <button className="btn sm" onClick={() => run(loadResps)}>Обновить</button>
                  <button className="btn sm cyan" onClick={importResp} disabled={!ds}>Импорт из задач</button>
                  <button className="btn sm green" onClick={() => { setRespForm({ id: null, name: '', position: '', email: '', phone: '' }); setModal('resp'); }}>＋ Ответственный</button>
                </span>
              </div>
              {respErr && <div className="ribbon err">Справочник: {respErr}<button className="x" onClick={() => setRespErr('')}>×</button></div>}
              <div className="grid2">
                <div className="card">
                  <h3>Справочник ответственных · {resps.length}
                    <span className="sp"><input className="mini" style={{ minWidth: 150 }} placeholder="Поиск по ФИО…" value={respQuery} onChange={(e) => setRespQuery(e.target.value)} /></span></h3>
                  <RespEditor />
                  <div style={{ maxHeight: '42vh', overflow: 'auto', marginTop: 12 }}>
                    <table><thead><tr><th>ФИО</th><th>Должность</th><th>Контакты</th><th>Задач</th><th></th></tr></thead><tbody>
                      {shownResps.map((r) => (
                        <tr key={r.id} className={respForm.id === r.id ? 'on' : ''}>
                          <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="avatar" style={{ width: 26, height: 26, flex: '0 0 26px', fontSize: 10 }}>{initials(r.name)}</span><span style={{ color: '#e9f0fa' }}>{r.name}</span></div></td>
                          <td>{r.position || '—'}</td>
                          <td className="muted">{[r.email, r.phone].filter(Boolean).join(' · ') || '—'}</td>
                          <td><span className={'tag ' + (r.tasks ? 'done' : '')}>{r.tasks}</span></td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button className="btn sm" onClick={() => setRespForm({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '' })}>Изменить</button>{' '}
                            <button className="btn sm danger" onClick={() => delResp(r)}>Удалить</button>
                          </td>
                        </tr>
                      ))}
                      {!shownResps.length && <tr><td colSpan="5" className="muted">{resps.length ? 'Ничего не найдено по запросу.' : 'Справочник пуст — нажмите «Импорт из задач» или добавьте запись вручную.'}</td></tr>}
                    </tbody></table>
                  </div>
                </div>
                <div className="card">
                  <h3>Перегрузки по людям
                    <span className="sp"><button className="btn sm" onClick={() => setAllDays(!allDays)}>{allDays ? 'Свернуть дни' : 'По дням'}</button></span></h3>
                  {overload.length ? (
                    <>
                      {overload.map((o) => (
                        <div className="person" key={o.name}>
                          <span className="avatar">{initials(o.name)}</span>
                          <div className="grow">
                            <div className="nm2">{o.name}</div>
                            <div className="muted">{ru(o.first)} → {ru(o.last)} · пик {Number(o.max).toFixed(2)} при ёмкости {o.capacity}</div>
                            <div className="load" style={{ marginTop: 5 }}><i style={{ width: Math.min(100, (o.max / Math.max(1, o.capacity)) * 50) + '%' }} /></div>
                          </div>
                          <span className="tag crit">{o.days} дн.</span>
                        </div>
                      ))}
                      {allDays && (
                        <div style={{ maxHeight: '34vh', overflow: 'auto', marginTop: 10 }}>
                          <table><thead><tr><th>Дата</th><th>Кто</th><th>Загрузка</th><th>Задачи</th></tr></thead><tbody>
                            {dayRows.map((c, i) => (
                              <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{ru(c.date)}</td><td>{tidy(c.name)}</td>
                                <td><span className="tag crit">{Number(c.units || 0).toFixed(2)} / {c.capacity}</span></td>
                                <td className="muted">{tidy(Array.isArray(c.tasks) ? c.tasks.map(clean).join('; ') : c.tasks)}</td></tr>
                            ))}
                          </tbody></table>
                        </div>
                      )}
                    </>
                  ) : <div className="empty"><b>Перегрузок нет</b>Загрузка исполнителей укладывается в ёмкость по всему проекту.</div>}
                </div>
              </div>
            </>
          )}

          {tab === 'fields' && (
            <div className="card"><h3>Пользовательские поля</h3>
              <table><thead><tr><th>Ключ</th><th>Название</th><th>Тип</th><th>Статус</th><th></th></tr></thead><tbody>
                {fields.map((f) => <tr key={f.id}><td className="muted">{f.key}</td><td style={{ color: '#e9f0fa' }}>{f.label}</td><td>{f.type}</td>
                  <td><span className={'tag ' + (f.visible ? 'done' : '')}>{f.visible ? 'видимо' : 'скрыто'}</span></td>
                  <td>{f.visible ? <button className="btn sm danger" onClick={() => hideField(f.id)}>Скрыть</button> : null}</td></tr>)}
                {!fields.length && <tr><td colSpan="5" className="muted">Полей пока нет — создайте первое ниже.</td></tr>}
              </tbody></table>
              <div className="two" style={{ marginTop: 14 }}>
                <div className="fld"><label>Ключ (латиница)</label><input className="inp" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} placeholder="site_ready" /></div>
                <div className="fld"><label>Название</label><input className="inp" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} placeholder="Готовность площадки" /></div>
                <div className="fld"><label>Тип</label><select className="inp" value={nf.type} onChange={(e) => setNf({ ...nf, type: e.target.value })}>
                  <option value="text">текст</option><option value="int">целое</option><option value="float">число</option><option value="date">дата</option><option value="bool">да/нет</option><option value="list">список</option></select></div>
                <div className="fld"><label>Ширина, px</label><input className="inp" type="number" value={nf.width} onChange={(e) => setNf({ ...nf, width: +e.target.value })} /></div>
              </div>
              {nf.type === 'list' && <div className="fld"><label>Значения (JSON)</label><input className="inp" value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} placeholder='["Готово","Частично","Нет"]' /></div>}
              <div className="drow"><button className="btn primary" onClick={addField}>Создать поле</button><button className="btn" onClick={loadFields}>Обновить список</button></div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid2">
              <div className="card"><h3>Облако Mail</h3>
                <div className="fld"><label>Логин</label><input className="inp" value={cfg.sync_user} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} /></div>
                <div className="fld"><label>Пароль внешнего приложения</label><input className="inp" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён' : 'из Mail ID'} /></div>
                <div className="two">
                  <div className="fld"><label>Папка базы</label><input className="inp" value={cfg.basa_dir} onChange={(e) => setCfg({ ...cfg, basa_dir: e.target.value })} /></div>
                  <div className="fld"><label>Имя устройства</label><input className="inp" value={cfg.device_name} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} /></div>
                </div>
                <div className="drow"><button className="btn primary" onClick={() => run(async () => { await persist(); setSecret(''); toast({ text: 'Настройки сохранены', tone: 'ok' }); })}>Сохранить</button>
                  <button className="btn" onClick={refresh}>Загрузить базу</button></div>
              </div>
              <div className="card"><h3>Как считается план</h3>
                <ul className="list">
                  <li><b>Расчётное начало</b> = максимум из планового начала и ограничений предшественников.</li>
                  <li><b>FS</b>: финиш предшественника + лаг + 1 рабочий день. <b>SS</b>: его старт + лаг. <b>FF/SF</b>: финиш/старт + лаг − длительность.</li>
                  <li><b>Окончание</b> = начало + длительность в рабочих днях.</li>
                  <li><b>С учётом людей</b> задачи одного исполнителя разносятся во времени.</li>
                  <li>Справочник ответственных и задачи пишутся в общую базу — «Управление проектами» видит те же данные.</li>
                </ul>
              </div>
            </div>
          )}
        </main>

        {selNode && (
          <section className="drawer">
            <div className="dhead">
              <div className="grow">
                <h2>{clean(selNode.name)}</h2>
                <div className="sub">№ {selNode.number} · {selNode.work_type || selNode.stage_ru || 'задача'} · {selNode.subproject || 'без подпроекта'}</div>
              </div>
              <button className="chev" title="Закрыть карточку" onClick={() => { setSel(null); setEdit(null); }}>✕</button>
            </div>

            <Sec id="dates" title="Сроки и расчёт">
              <div className="meta">
                <u>План</u><b>{ru(selNode.start_plan)} → {ru(selNode.end_plan)}</b>
                <u>Расчёт CPM</u><b style={{ color: '#bcd6ff' }}>{ru(selNode.es)} → {ru(selNode.ef)}</b>
                <u>С людьми</u><b style={{ color: '#22d3ee' }}>{ru(selNode.level_start)} → {ru(selNode.level_end)}</b>
                <u>Факт</u><b>{ru(selNode.start_fact)} → {ru(selNode.end_fact)}</b>
                <u>Резерв</u><b style={{ color: selNode.critical ? '#ffb3ba' : '#a9f0cb' }}>{selNode.slack == null ? '—' : selNode.slack + ' дн.'}</b>
              </div>
              {breakdown && (
                <div className="calc">
                  <div className="r"><span className="k">Плановое начало</span><span className="v">{ru(breakdown.planStart)}</span></div>
                  {breakdown.preds.length === 0 && <div className="r"><span className="k">Предшественники</span><span className="v">нет</span></div>}
                  {breakdown.preds.map((x) => (
                    <div className="r" key={x.l.id}>
                      <span className="k"><span className={'tag ' + String(x.l.type).toLowerCase()}>{x.l.type}</span> {clean(x.p ? x.p.name : x.l.dep_name)}<br /><span style={{ fontSize: 11 }}>{x.rule || 'нет дат у предшественника'}</span></span>
                      <span className="v">{x.limit ? ru(x.limit) : '—'}</span>
                    </div>
                  ))}
                  <div className="r"><span className="k">Расчётное начало = max(ограничения)</span><span className="v hi">{ru(breakdown.es)}</span></div>
                  <div className="r"><span className="k">Длительность</span><span className="v">{breakdown.dur} раб. дн.</span></div>
                  <div className="r"><span className="k">Расчётное окончание</span><span className="v hi">{ru(breakdown.ef)}</span></div>
                  {breakdown.levShift > 0 && <div className="r"><span className="k">Сдвиг выравниванием людей</span><span className="v warnv">+{breakdown.levShift} раб. дн.</span></div>}
                  <div className="formula"><b>ES</b> = max(план{breakdown.preds.length ? ', предшественники' : ''}) · <b>EF</b> = ES + длительность (раб. дни)<br />FS: финиш + лаг + 1 · SS: старт + лаг · FF/SF: финиш/старт + лаг − длительность</div>
                  {breakdown.driver && breakdown.es && breakdown.planStart && t0(breakdown.es) > t0(breakdown.planStart) ? (
                    <div className="shift">Начало сдвинуто с {ru(breakdown.planStart)} на {ru(breakdown.es)} — ограничение: {breakdown.driver.why}.</div>
                  ) : (
                    <div className="shift ok">Расчёт стартует от плановой даты {ru(breakdown.planStart)}.</div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 11 }}>
                    <Sw on={calc.preds} set={(v) => setCalc({ ...calc, preds: v })}>Учитывать предшественников</Sw>
                    <Sw on={calc.notBefore} set={(v) => setCalc({ ...calc, notBefore: v })}>Не раньше планового начала</Sw>
                    <Sw on={calc.level} set={(v) => setCalc({ ...calc, level: v })}>Даты предшественников с учётом людей</Sw>
                  </div>
                  <div className="fld" style={{ marginTop: 10 }}>
                    <label>Длительность для сценария: {breakdown.dur} раб. дн.</label>
                    <input className="rng" type="range" min="1" max="180" value={breakdown.dur} onChange={(e) => setCalc({ ...calc, dur: +e.target.value })} />
                  </div>
                  <div className="r" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><span className="k">Ваш сценарий</span><span className="v hi">{ru(breakdown.es)} → {ru(breakdown.ef)}</span></div>
                  {calc.dur != null && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setCalc({ ...calc, dur: null })}>Вернуть исходную длительность</button>}
                </div>
              )}
            </Sec>

            <Sec id="edit" title="Правка задачи">
              {!edit ? (
                <div className="drow" style={{ marginTop: 0 }}>
                  <button className="btn primary" onClick={startEdit}>Изменить</button>
                  <button className="btn green" onClick={() => openTask(selNode)}>＋ Подзадача</button>
                  <button className="btn danger" onClick={delWork}>Удалить</button>
                </div>
              ) : (
                <>
                  <div className="fld"><label>Наименование</label><input className="inp" value={edit.patch.name} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, name: e.target.value } })} /></div>
                  <div className="fld"><label>Ответственный</label><RespCombo value={edit.patch.responsible} onChange={(v) => setEdit({ ...edit, patch: { ...edit.patch, responsible: v } })} /></div>
                  <div className="fld"><label>Статус</label>
                    <select className="inp" value={edit.patch.status} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, status: e.target.value } })}>
                      {Array.from(new Set(['Не начато', 'В работе', 'Выполнено', ...uniq('status'), edit.patch.status].filter(Boolean))).map((s) => <option key={s} value={s}>{s}</option>)}
                    </select></div>
                  <div className="fld"><label>Готовность: {edit.patch.progress}%</label>
                    <input className="rng" type="range" min="0" max="100" step="5" value={edit.patch.progress} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, progress: +e.target.value } })} /></div>
                  <div className="two">
                    <div className="fld"><label>Начало (ДД.ММ.ГГГГ)</label><input className="inp" value={edit.patch.start_plan} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, start_plan: e.target.value } })} placeholder="13.11.2026" /></div>
                    <div className="fld"><label>Длительность</label><input className="inp" type="number" min="0" value={edit.patch.duration_qty} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_qty: +e.target.value } })} /></div>
                  </div>
                  <div className="fld"><label>Единица</label><select className="inp" value={edit.patch.duration_unit} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_unit: e.target.value } })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
                  <div className="drow"><button className="btn primary" onClick={saveWork}>Сохранить</button><button className="btn" onClick={() => setEdit(null)}>Отмена</button></div>
                </>
              )}
            </Sec>

            <Sec id="hier" title="Иерархия" count={'подзадач: ' + descendants(selNode.id).size}>
              <div className="fld"><label>Входит в задачу</label>
                <select className="inp" value={parentOf(selNode) ? parentOf(selNode).number : ''}
                  onChange={(e) => { const v = e.target.value; reparent(selNode.id, v ? (byNumber(v) || {}).id || null : null); }}>
                  <option value="">— корневая задача —</option>
                  {merged.filter((t) => t.id !== selNode.id && !descendants(selNode.id).has(t.id)).map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
                </select></div>
              <div className="drow" style={{ marginTop: 0 }}>
                <button className="btn sm" disabled={!parentOf(selNode)} onClick={() => reparent(selNode.id, null)}>Сделать корневой</button>
                <button className="btn sm" onClick={() => { expandPath(selNode.id); reveal(selNode.id); }}>Показать в дереве</button>
              </div>
              <div className="muted" style={{ marginTop: 8 }}>{parentOf(selNode) ? 'Сейчас входит в «' + clean(parentOf(selNode).name) + '».' : 'Сейчас корневая задача.'} Иерархия не влияет на расчёт дат.</div>
            </Sec>

            <Sec id="deps" title="Зависимости" count={allLinks.filter((l) => l.succ_id === selNode.id).length}>
              {allLinks.filter((l) => l.succ_id === selNode.id).map((l) => (
                <div className="dep" key={l.id}>
                  <span className={'tag ' + String(l.type).toLowerCase()}>{l.type}</span>
                  <span className="t" title={clean(l.dep_name)}>{clean(l.dep_name)}</span>
                  <span className="muted">{l.type === 'NONE' ? 'не влияет' : (l.lag || 0) + ' дн.'}</span>
                  <button className="btn sm danger" onClick={() => delLink(l)}>×</button>
                </div>
              ))}
              {!allLinks.filter((l) => l.succ_id === selNode.id).length && <div className="muted" style={{ marginBottom: 8 }}>Задача ни от чего не зависит.</div>}
              <button className="btn sm cyan" onClick={() => openLink(selNode.number)}>＋ Зависимость</button>
              {allLinks.filter((l) => l.pred_id === selNode.id).length > 0 && (
                <div className="muted" style={{ marginTop: 8 }}>От этой задачи зависят: {allLinks.filter((l) => l.pred_id === selNode.id).map((l) => clean(l.work_name) + ' (' + l.type + ')').join(', ')}</div>
              )}
            </Sec>
          </section>
        )}
      </div>

      {modal === 'resp' && (
        <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal">
            <h2>Справочник ответственных</h2>
            <div className="sub">Таблица responsibles общей базы «{cfg.basa_dir}». Переименование автоматически обновляет назначения в задачах.</div>
            {respErr && <div className="ribbon err">Ошибка: {respErr}<button className="x" onClick={() => setRespErr('')}>×</button></div>}
            <RespEditor />
            <div className="sec">
              <h4>Все ответственные ({resps.length})</h4>
              <table><thead><tr><th>ФИО</th><th>Должность</th><th>Контакты</th><th>Задач</th><th></th></tr></thead><tbody>
                {resps.map((r) => (
                  <tr key={r.id} className={respForm.id === r.id ? 'on' : ''}>
                    <td style={{ color: '#e9f0fa' }}>{r.name}</td><td>{r.position || '—'}</td>
                    <td className="muted">{[r.email, r.phone].filter(Boolean).join(' · ') || '—'}</td>
                    <td><span className={'tag ' + (r.tasks ? 'done' : '')}>{r.tasks}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn sm" onClick={() => setRespForm({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '' })}>Изменить</button>{' '}
                      <button className="btn sm danger" onClick={() => delResp(r)}>Удалить</button>
                    </td>
                  </tr>
                ))}
                {!resps.length && <tr><td colSpan="5" className="muted">Пока пусто — нажмите «Импорт из задач».</td></tr>}
              </tbody></table>
            </div>
            <div className="foot"><button className="btn" onClick={() => setModal(null)}>Закрыть</button></div>
          </div>
        </div>
      )}

      {modal === 'task' && taskForm && (
        <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal">
            <h2>Новая задача</h2>
            <div className="sub">Номер присвоится автоматически. Задача сразу попадёт в дерево и на диаграмму.</div>
            <div className="fld"><label>Наименование</label><input className="inp" autoFocus value={taskForm.name} onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })} placeholder="Изготовление корпуса" /></div>
            <div className="two">
              <div className="fld"><label>Входит в задачу</label>
                <select className="inp" value={taskForm.parent} onChange={(e) => setTaskForm({ ...taskForm, parent: e.target.value })}>
                  <option value="">— корневая —</option>
                  {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
                </select></div>
              <div className="fld"><label>Ответственный</label><RespCombo value={taskForm.responsible} onChange={(v) => setTaskForm({ ...taskForm, responsible: v })} /></div>
              <div className="fld"><label>Вид работ</label>
                <input className="inp" list="wt" value={taskForm.work_type} onChange={(e) => setTaskForm({ ...taskForm, work_type: e.target.value })} placeholder="Изготовление" />
                <datalist id="wt">{uniq('work_type').map((v) => <option key={v} value={v} />)}</datalist></div>
              <div className="fld"><label>Подпроект</label>
                <input className="inp" list="sp" value={taskForm.subproject} onChange={(e) => setTaskForm({ ...taskForm, subproject: e.target.value })} />
                <datalist id="sp">{uniq('subproject').map((v) => <option key={v} value={v} />)}</datalist></div>
              <div className="fld"><label>Начало (ДД.ММ.ГГГГ)</label><input className="inp" value={taskForm.start_plan} onChange={(e) => setTaskForm({ ...taskForm, start_plan: e.target.value })} /></div>
              <div className="fld"><label>Длительность</label><input className="inp" type="number" min="0" value={taskForm.duration_qty} onChange={(e) => setTaskForm({ ...taskForm, duration_qty: +e.target.value })} /></div>
              <div className="fld"><label>Единица</label><select className="inp" value={taskForm.duration_unit} onChange={(e) => setTaskForm({ ...taskForm, duration_unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
              <div className="fld"><label>Статус</label><select className="inp" value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}>
                {Array.from(new Set(['Не начато', 'В работе', 'Выполнено', ...uniq('status')])).map((s) => <option key={s}>{s}</option>)}</select></div>
            </div>
            <div className="sec">
              <h4>Зависимость (необязательно)</h4>
              <div className="two">
                <div className="fld"><label>Зависит от задачи</label>
                  <select className="inp" value={taskForm.depends_on} onChange={(e) => setTaskForm({ ...taskForm, depends_on: e.target.value })}>
                    <option value="">— нет —</option>
                    {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
                  </select></div>
                <div className="fld"><label>Тип связи</label><select className="inp" value={taskForm.link_type} onChange={(e) => setTaskForm({ ...taskForm, link_type: e.target.value })}>
                  {LINKS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></div>
              </div>
              <div className="fld" style={{ maxWidth: 200 }}><label>Лаг, дней</label><input className="inp" type="number" disabled={taskForm.link_type === 'NONE'} value={taskForm.link_type === 'NONE' ? 0 : taskForm.lag} onChange={(e) => setTaskForm({ ...taskForm, lag: +e.target.value })} /></div>
              {taskForm.link_type === 'NONE' && <div className="hint">«Нет связи» — запись сохранится, но расчёт дат не изменится.</div>}
            </div>
            <div className="foot"><button className="btn" onClick={() => setModal(null)}>Отмена</button><button className="btn primary" onClick={createTask}>Создать задачу</button></div>
          </div>
        </div>
      )}

      {modal === 'link' && linkForm && (
        <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" style={{ width: 'min(620px,96vw)' }}>
            <h2>Новая зависимость</h2>
            <div className="sub">Пример: «Производство» зависит от «Проектирования» по FS — производство начнётся после окончания проектирования.</div>
            <div className="fld"><label>Задача-преемник (которая зависит)</label>
              <select className="inp" value={linkForm.number} onChange={(e) => setLinkForm({ ...linkForm, number: e.target.value })}>
                <option value="">— выберите —</option>
                {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
              </select></div>
            <div className="fld"><label>Зависит от (предшественник)</label>
              <select className="inp" value={linkForm.depends} onChange={(e) => setLinkForm({ ...linkForm, depends: e.target.value })}>
                <option value="">— выберите —</option>
                {merged.filter((t) => String(t.number) !== String(linkForm.number)).map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
              </select></div>
            <div className="two">
              <div className="fld"><label>Тип связи</label><select className="inp" value={linkForm.type} onChange={(e) => setLinkForm({ ...linkForm, type: e.target.value })}>
                {LINKS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></div>
              <div className="fld"><label>Лаг, дней</label><input className="inp" type="number" disabled={linkForm.type === 'NONE'} value={linkForm.type === 'NONE' ? 0 : linkForm.lag} onChange={(e) => setLinkForm({ ...linkForm, lag: +e.target.value })} /></div>
            </div>
            <div className="hint">{linkForm.type === 'NONE' ? '«Нет связи» — хранится в базе, но на расчёт дат не влияет.' : 'Циклы запрещены: приложение сообщит, если связь замыкает цепочку.'}</div>
            <div className="foot"><button className="btn" onClick={() => setModal(null)}>Отмена</button><button className="btn primary" onClick={addLink}>Сохранить связь</button></div>
          </div>
        </div>
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + (t.tone || '')}>
            <span style={{ flex: 1 }}>{t.text}</span>
            {t.action && <button onClick={() => { t.action.fn(); setToasts((x) => x.filter((i) => i.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}