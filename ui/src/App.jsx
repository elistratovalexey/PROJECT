import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as tree from './tree.js';
import { Sw } from './bits.jsx';
import Drawer from './drawer.jsx';
import { TaskModal, LinkModal, RespModal } from './modals.jsx';
import { PlanTab, WorksTab, LinksTab, PeopleTab, FieldsTab, SettingsTab } from './tabs.jsx';
import { clean, ru, iso, dt, t0, hue, download, datesOf, PLAN_KEYS, linkId } from './lib.js';

const call = (m, a) => { if (!window.pm) throw new Error('Файл открыт в браузере. Запустите приложение Project Manager.'); return window.pm.invoke(m, a); };
const DEF_VIEW = { dayW: 13, rowH: 26, grid: true, labels: true, ghost: true, critOnly: false, showDone: true, groupSub: false, mode: 'level', people: 100, accent: '#2f7dff' };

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
  const [respForm, setRespForm] = useState({ id: null, name: '', position: '', email: '', phone: '' });
  const [allDays, setAllDays] = useState(false);
  const [modal, setModal] = useState(null);
  const [taskForm, setTaskForm] = useState(null);
  const [linkForm, setLinkForm] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [rootDrop, setRootDrop] = useState(false);
  const [sideOpen, setSideOpen] = useState(true);
  const [calc, setCalc] = useState({ preds: true, notBefore: true, dur: null });
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [toasts, setToasts] = useState([]);
  const [view, setView] = useState(DEF_VIEW);
  const searchRef = useRef(null), ganttRef = useRef(null), timers = useRef([]), rowRefs = useRef({});

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const toast = (t) => { const id = Math.random().toString(36).slice(2); setToasts((x) => [...x, { id, ...t }]); timers.current.push(setTimeout(() => setToasts((x) => x.filter((i) => i.id !== id)), t.action ? 7000 : 4200)); };
  const reveal = (id) => { setFlash(id); timers.current.push(setTimeout(() => setFlash((x) => (x === id ? null : x)), 1500)); timers.current.push(setTimeout(() => { const el = rowRefs.current[id]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, 80)); };
  const setPeople = (v) => { const p = Math.max(0, Math.min(100, Number(v) || 0)); setView((x) => ({ ...x, people: p, mode: p === 0 ? 'cpm' : (x.mode === 'plan' ? 'plan' : 'level') })); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { document.documentElement.style.setProperty('--accent', view.accent); }, [view.accent]);

  const reload = async (id) => { const p = id || pid; if (p) setData(await call('basa.project', { id: p })); };
  const loadResps = async () => { try { setResps(await call('basa.resp.list')); setRespErr(''); } catch (e) { setRespErr(e.message); } };

  useEffect(() => { (async () => {
    setBusy(true);
    try { setMeta(await call('meta')); } catch (e) { setErr('Ядро приложения: ' + e.message); }
    let st = null;
    try { st = await call('settings.get'); setCfg(st); } catch (e) { setErr('Настройки: ' + e.message); }
    try { await loadResps(); } catch (e) { /* справочник подтянется позже */ }
    if (st && st.sync_user && st.has_secret) {
      try { await call('basa.sync'); } catch (e) { toast({ text: 'Автосинхронизация: ' + e.message, tone: 'warn' }); }
      try {
        const l = await call('basa.refresh'); setProjects(l.projects);
        if (l.projects.length) { const id = l.projects[0].id; setPid(id); setData(await call('basa.project', { id })); }
        else setMsg('База загружена, но проектов в ней нет.');
      } catch (e) { setErr('База из облака: ' + e.message); setTab('settings'); }
    } else {
      setTab('settings');
      setMsg('Заполните подключение к Облаку Mail ниже и нажмите «Сохранить и подключить».');
    }
    setBusy(false);
  })(); }, []);
  useEffect(() => { if (!pid) return; try { const raw = localStorage.getItem('pm.view.' + pid); if (raw) { const v = JSON.parse(raw); setFilter(v.filter || 'all'); setSort(v.sort || 'tree'); setTab(v.tab || 'plan'); setCollapsed(new Set(v.collapsed || [])); if (v.view) setView((x) => ({ ...x, ...v.view })); } } catch (e) {} }, [pid]);
  useEffect(() => { if (pid) try { localStorage.setItem('pm.view.' + pid, JSON.stringify({ filter, sort, tab, collapsed: [...collapsed], view })); } catch (e) {} }, [pid, filter, sort, tab, collapsed, view]);
  useEffect(() => { setCalc({ preds: true, notBefore: true, dur: null }); }, [sel]);

  const plan = data && data.plan, ds = data && data.dataset;
  const merged = useMemo(() => {
    if (!ds) return [];
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    return ds.tasks.map((t) => { const p = byId.get(t.id) || {}; const o = Object.assign({}, t); PLAN_KEYS.forEach((k) => { if (p[k] !== undefined) o[k] = p[k]; }); return o; });
  }, [ds, plan]);
  const allLinks = useMemo(() => {
    if (!ds) return [];
    const byId = new Map(merged.map((t) => [t.id, t]));
    return ((ds.links_all || ds.deps) || []).map((l) => { const w = byId.get(l.succ_id), d = byId.get(l.pred_id);
      return Object.assign({}, l, { raw_id: l.raw_id != null ? l.raw_id : Number(String(l.id).replace(/^ln/, '')),
        work_name: l.work_name || (w ? w.name : '—'), dep_name: l.dep_name || (d ? d.name : '—'),
        work_number: w ? w.number : '', dep_number: d ? d.number : '' }); });
  }, [ds, merged]);
  const activeLinks = allLinks.filter((l) => l.type !== 'NONE');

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
    const byId = new Map(merged.map((t) => [t.id, t]));
    const anc = (id) => { const out = []; let cur = byId.get(id); let g = 0; while (cur && cur.parent_id && g++ < 80) { out.push(cur.parent_id); cur = byId.get(cur.parent_id); } return out; };
    const roots = tree.build(merged, { group: view.groupSub });
    const flat = tree.flatten(roots, collapsed, '');
    const structural = new Set(flat.map((r) => r.node.id));
    const rescued = merged.filter((t) => !structural.has(t.id)).map((n) => ({ node: Object.assign({}, n, { children: [], agg: { kids: 0, count: 1, progress: n.progress || 0 } }), depth: 0, kids: false, open: false, rescued: true }));
    const rescuedIds = new Set(rescued.map((r) => r.node.id));
    let base;
    if (sort === 'tree') base = flat.concat(rescued);
    else {
      const arr = merged.slice();
      const cmp = { start: (a, b) => String(datesOf(a, view.mode).s || '9').localeCompare(String(datesOf(b, view.mode).s || '9')),
        slack: (a, b) => (a.slack == null ? 9999 : a.slack) - (b.slack == null ? 9999 : b.slack),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0),
        name: (a, b) => clean(a.name).localeCompare(clean(b.name), 'ru') }[sort];
      arr.sort(cmp); base = arr.map((n) => ({ node: n, depth: 0, kids: false, open: false }));
    }
    const passing = new Set(merged.filter((t) => pass(t) || rescuedIds.has(t.id)).map((t) => t.id));
    const keep = new Set(passing);
    passing.forEach((id) => anc(id).forEach((a) => keep.add(a)));
    const groupVisible = (g) => merged.some((t) => t.subproject && ('grp:' + t.subproject) === g.id && keep.has(t.id));
    const shown = base.filter((r) => (r.node.group ? groupVisible(r.node) : keep.has(r.node.id)));
    const dedup = []; const seen = new Set();
    shown.forEach((r) => { if (!seen.has(r.node.id)) { seen.add(r.node.id); dedup.push(r); } });
    return { rows: dedup, hidden: merged.filter((t) => !passing.has(t.id)).length };
  }, [ds, merged, collapsed, query, filter, sort, view.showDone, view.critOnly, view.mode, view.groupSub]);
  const rows = treeData.rows;
  const selNode = useMemo(() => merged.find((t) => t.id === sel) || null, [merged, sel]);
  const byNumber = (n) => merged.find((t) => String(t.number) === String(n));
  const parentOf = (t) => (t && t.parent_id ? merged.find((x) => x.id === t.parent_id) || null : null);
  const descendants = (id) => { const out = new Set(); const walk = (x) => merged.filter((t) => t.parent_id === x).forEach((c) => { if (!out.has(c.id)) { out.add(c.id); walk(c.id); } }); walk(id); return out; };
  const ancestorsOf = (id) => { const out = []; let cur = merged.find((t) => t.id === id); let g = 0; while (cur && cur.parent_id && g++ < 60) { out.push(cur.parent_id); cur = merged.find((t) => t.id === cur.parent_id); } return out; };
  const expandPath = (id) => setCollapsed((c) => { const n = new Set(c); ancestorsOf(id).forEach((a) => n.delete(a)); return n; });
  const toggle = (id) => { const c = new Set(collapsed); c.has(id) ? c.delete(id) : c.add(id); setCollapsed(c); };
  const pick = (id) => { setSel(id); setEdit(null); expandPath(id); reveal(id); };
  const showEverything = () => { setFilter('all'); setQuery(''); setSort('tree'); setCollapsed(new Set()); setBulk(new Set()); setView((v) => ({ ...v, showDone: true, critOnly: false, groupSub: false })); toast({ text: 'Показаны все задачи: ' + (ds ? ds.tasks.length : 0), tone: 'ok' }); };
  const uniq = (k) => Array.from(new Set(merged.map((t) => t[k]).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'ru'));
  const respNames = Array.from(new Set([...resps.map((r) => r.name), ...merged.map((t) => t.responsible).filter(Boolean)])).sort((a, b) => String(a).localeCompare(String(b), 'ru'));
  const stats = useMemo(() => { const t = (plan && plan.tasks) || []; const done = t.filter((x) => (x.progress || 0) >= 100).length;
    return { total: t.length, done, avg: t.length ? Math.round(t.reduce((a, b) => a + (b.progress || 0), 0) / t.length) : 0, crit: ((plan && plan.critical_path) || []).length, conflicts: ((plan && plan.conflicts) || []).length }; }, [plan]);
  const overload = useMemo(() => {
    if (!plan) return [];
    if (plan.overload && plan.overload.length) return plan.overload;
    const per = new Map();
    (plan.conflicts || []).forEach((c) => { const k = c.name || c.resource || '—';
      const cur = per.get(k) || { name: k, days: 0, max: 0, capacity: c.capacity || 1, first: c.date, last: c.date, tasks: new Set() };
      cur.days++; cur.max = Math.max(cur.max, Number(c.units) || 0);
      if (c.date && (!cur.first || c.date < cur.first)) cur.first = c.date;
      if (c.date && (!cur.last || c.date > cur.last)) cur.last = c.date;
      (Array.isArray(c.tasks) ? c.tasks : []).forEach((t) => cur.tasks.add(t)); per.set(k, cur); });
    return Array.from(per.values()).map((x) => Object.assign({}, x, { tasks: Array.from(x.tasks) })).sort((a, b) => b.days - a.days);
  }, [plan]);
  const noPeople = view.people === 0;

  const persist = async () => { const p = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name }; if (secret) p.secret = secret; await call('settings.set', p); setCfg(await call('settings.get')); };
  const refresh = () => run(async () => { await persist(); const r = await call('basa.refresh'); setProjects(r.projects); const id = pid || (r.projects[0] && r.projects[0].id); if (id) { setPid(id); await reload(id); await loadResps(); } toast({ text: 'База загружена: проектов ' + r.projects.length, tone: 'ok' }); });
  const doSync = () => run(async () => { const r = await call('basa.sync'); setMsg('Принято из облака: ' + r.ops + ' · конфликтов: ' + r.conflicts + (r.pushed ? ' · ваши правки выгружены' : ' · выгружать нечего')); const l = await call('basa.refresh'); setProjects(l.projects); const id = pid || (l.projects[0] && l.projects[0].id); if (id) { setPid(id); await reload(id); await loadResps(); } toast({ text: r.pushed ? 'Синхронизировано, изменения в облаке' : 'Синхронизировано, облако актуально', tone: 'ok' }); });
  const open = (id) => run(async () => { setPid(id); setSel(null); setEdit(null); setBulk(new Set()); await reload(id); await loadResps(); });

  const openTask = (parent) => { const p = parent ? byNumber(parent.number) : null;
    setTaskForm({ name: '', work_type: (p && p.work_type) || '', subproject: (p && p.subproject) || '', responsible: (p && p.responsible) || '',
      parent: p ? String(p.number) : '', start_plan: p && p.end_plan ? ru(p.end_plan) : iso(new Date()).split('-').reverse().join('.'),
      duration_qty: 5, duration_unit: 'Рабочие дни', status: 'Не начато', progress: 0, depends_on: p ? String(p.number) : '', link_type: 'FS', lag: 0 });
    setModal('task'); };
  const createTask = () => run(async () => {
    const f = taskForm; if (!String(f.name || '').trim()) throw new Error('Укажите наименование задачи');
    const parent = f.parent ? byNumber(f.parent) : null;
    const r = await call('basa.create', { project: pid, data: { name: f.name.trim(), work_type: f.work_type, subproject: f.subproject, responsible: f.responsible,
      parent_id: parent ? Number(String(parent.id).replace(/^pf/, '')) : 0, start_plan: f.start_plan, duration_qty: Number(f.duration_qty) || 1,
      duration_unit: f.duration_unit, status: f.status, progress: Number(f.progress) || 0, depends_on: f.depends_on ? Number(f.depends_on) : 0, link_type: f.link_type, lag: Number(f.lag) || 0 } });
    setModal(null); setTaskForm(null);
    const fresh = await call('basa.project', { id: pid }); setData(fresh); await loadResps();
    const t = fresh.dataset.tasks.find((x) => String(x.number) === String(r.number));
    if (t) { setSel(t.id); expandPath(t.id); reveal(t.id); }
    toast({ text: 'Задача №' + r.number + ' создана. Не забудьте синхронизировать.', tone: 'ok' });
  });
  const startEdit = () => setEdit({ number: selNode.number, patch: { name: clean(selNode.raw_name || selNode.name), responsible: selNode.responsible || '', status: selNode.status || '', progress: selNode.progress || 0, start_plan: selNode.start_plan ? ru(selNode.start_plan) : '', duration_qty: selNode.duration_days || 1, duration_unit: 'Рабочие дни' } });
  const saveWork = () => run(async () => { const num = edit.number, patch = edit.patch;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => String(t.number) === String(num) ? Object.assign({}, t, patch) : t) }) }));
    setEdit(null); await call('basa.update', { project: pid, number: num, patch }); await reload(); await loadResps(); reveal(sel);
    toast({ text: 'Задача сохранена. Нажмите «Синхронизировать».', tone: 'ok' }); });
  const delWork = () => { const node = selNode, snapshot = data;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.filter((t) => t.id !== node.id) }) }));
    setSel(null); setEdit(null);
    const h = setTimeout(async () => { try { await call('basa.delete', { project: pid, number: node.number }); await reload(); } catch (e) { setData(snapshot); setErr(e.message); } }, 6500);
    timers.current.push(h);
    toast({ text: 'Удалено: ' + clean(node.name), tone: 'warn', action: { label: 'Отменить', fn: () => { clearTimeout(h); setData(snapshot); toast({ text: 'Удаление отменено', tone: 'ok' }); } } }); };
  const reparent = (srcId, targetId) => run(async () => {
    const src = merged.find((t) => t.id === srcId); if (!src) throw new Error('Задача не найдена');
    const target = targetId ? merged.find((t) => t.id === targetId) : null;
    if (targetId && !target) throw new Error('Не найдена задача-родитель');
    if (target && (target.id === src.id || descendants(src.id).has(target.id))) throw new Error('Нельзя вложить задачу в её же потомка');
    const prev = parentOf(src);
    if ((prev ? prev.id : null) === (target ? target.id : null)) { reveal(src.id); return; }
    const prevNum = prev ? prev.number : '';
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => t.id === src.id ? Object.assign({}, t, { parent_id: target ? target.id : null }) : t) }) }));
    try { await call('basa.parent', { project: pid, number: src.number, parent: target ? target.number : '' }); }
    catch (e) { setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => t.id === src.id ? Object.assign({}, t, { parent_id: prev ? prev.id : null }) : t) }) })); throw e; }
    await reload(); setSel(src.id); expandPath(src.id); reveal(src.id);
    toast({ text: target ? '«' + clean(src.name) + '» → в «' + clean(target.name) + '»' : '«' + clean(src.name) + '» → корневая задача', tone: 'ok',
      action: { label: 'Отменить', fn: () => run(async () => { await call('basa.parent', { project: pid, number: src.number, parent: prevNum }); await reload(); expandPath(src.id); reveal(src.id); }) } });
  });
  const openLink = (n) => { setLinkForm({ number: String(n || (selNode ? selNode.number : '')), depends: '', type: 'FS', lag: 0 }); setModal('link'); };
  const addLink = () => run(async () => { const f = linkForm;
    if (!f.number || !f.depends) throw new Error('Выберите обе задачи');
    if (String(f.number) === String(f.depends)) throw new Error('Задача не может зависеть от самой себя');
    await call('basa.link.add', { project: pid, number: Number(f.number), depends: Number(f.depends), type: f.type, lag: Number(f.lag) || 0 });
    setModal(null); setLinkForm(null); await reload(); toast({ text: f.type === 'NONE' ? 'Связь «Нет связи» сохранена' : 'Зависимость добавлена: ' + f.type, tone: 'ok' }); });
  const delLink = (l) => run(async () => { await call('basa.link.del', { id: linkId(l) }); await reload();
    toast({ text: 'Связь удалена', tone: 'warn', action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.link.add', { project: pid, number: l.work_number, depends: l.dep_number, type: l.type, lag: l.lag }); await reload(); }) } }); });
  const bulkDone = () => run(async () => { const ids = [...bulk]; if (!ids.length) return; const snapshot = data;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => ids.includes(t.id) ? Object.assign({}, t, { progress: 100, status: 'Выполнено' }) : t) }) }));
    setBulk(new Set());
    try { for (const id of ids) { const t = ds.tasks.find((x) => x.id === id); if (t) await call('basa.update', { project: pid, number: t.number, patch: { progress: 100, status: 'Выполнено' } }); }
      await reload(); toast({ text: 'Отмечено выполненных: ' + ids.length, tone: 'ok' }); } catch (e) { setData(snapshot); setErr(e.message); } });
  const openRespModal = () => { setRespForm({ id: null, name: '', position: '', email: '', phone: '' }); setModal('resp'); };
  const saveResp = () => run(async () => { const f = respForm; if (!String(f.name || '').trim()) throw new Error('Укажите ФИО');
    if (f.id) { const r = await call('basa.resp.update', { id: f.id, patch: { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone } }); if (r && r.renamed) await reload(); }
    else await call('basa.resp.add', { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone });
    setRespForm({ id: null, name: '', position: '', email: '', phone: '' }); await loadResps(); toast({ text: f.id ? 'Ответственный обновлён' : 'Ответственный добавлен', tone: 'ok' }); });
  const delResp = (r) => run(async () => { const res = await call('basa.resp.del', { id: r.id }); await loadResps();
    if (respForm.id === r.id) setRespForm({ id: null, name: '', position: '', email: '', phone: '' });
    toast({ text: 'Удалён: ' + r.name, tone: 'warn', action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.resp.add', (res && res.row) || r); await loadResps(); }) } }); });
  const importResp = () => run(async () => { const r = await call('basa.resp.import'); await loadResps(); toast({ text: r.added ? 'Импортировано из задач: ' + r.added : 'Все исполнители уже в справочнике', tone: 'ok' }); });
  const loadFields = () => run(async () => setFields(await call('basa.fields')));
  const addField = () => run(async () => { await call('basa.field.add', nf); setNf({ key: '', label: '', type: 'text', options: '', width: 120 }); await loadFields(); await reload(); toast({ text: 'Поле создано', tone: 'ok' }); });
  const hideField = (id) => run(async () => { await call('basa.field.hide', { id }); await loadFields(); toast({ text: 'Поле скрыто', tone: 'warn' }); });
  const checkUpdate = () => run(async () => setUpd(await call('update.check')));
  const installUpdate = () => run(async () => { const r = await call('update.install', upd); toast({ text: r.message, tone: 'ok' }); });
  const exportCsv = () => { if (!ds) return; const head = '№;Задача;Вид;Подпроект;Ответственный;План начало;План конец;Расчёт начало;Расчёт конец;Дни;Готовность;Статус;Резерв;Входит в';
    const body = rows.filter((r) => !r.node.group).map(({ node: t }) => { const p = parentOf(t); const d = datesOf(t, view.mode);
      return [t.number, clean(t.name), t.work_type || '', t.subproject || '', t.responsible || '', ru(t.start_plan), ru(t.end_plan), ru(d.s), ru(d.e), t.duration_days || '', t.progress || 0, t.status || '', t.slack == null ? '' : t.slack, p ? clean(p.name) : ''].join(';'); });
    download('works.csv', '\ufeff' + [head].concat(body).join('\n'), 'text/csv;charset=utf-8'); toast({ text: 'Выгружено строк: ' + body.length, tone: 'ok' }); };
  const exportSvg = () => { if (!ganttRef.current) return; download('gantt.svg', new XMLSerializer().serializeToString(ganttRef.current), 'image/svg+xml'); toast({ text: 'Диаграмма сохранена', tone: 'ok' }); };
  const resetView = () => { setView(DEF_VIEW); setFilter('all'); setSort('tree'); setQuery(''); setCollapsed(new Set()); toast({ text: 'Вид сброшен' }); };

  useEffect(() => { const h = (e) => { const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
      if (e.key === 'Escape') { if (modal) setModal(null); else { setSel(null); setEdit(null); } }
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current && searchRef.current.focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); if (ds) openTask(); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [modal, ds]);

  return (
    <div className="app">
      <header className="hdr">
        <div className="brand"><span className="mark" /><div><b>PROJECT<span>MANAGER</span></b><i>v{meta.version || '—'} · ядро {String(meta.core_build || '—').slice(0, 16).replace('T', ' ')}</i></div></div>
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
          <button className={"btn sm " + (cfg.sync_user && cfg.has_secret ? "green" : "danger")} onClick={() => setTab("settings")} title="Подключение к Облаку Mail">{cfg.sync_user && cfg.has_secret ? "☁ " + cfg.basa_dir : "☁ нет подключения"}</button>
          <button className="btn" onClick={checkUpdate} disabled={busy}>Обновление</button>
        </div>
      </header>

      <div className="strip">
        <div className="tabs">
          {[['plan', 'План'], ['works', 'Задачи'], ['links', 'Связи'], ['people', 'Люди'], ['fields', 'Поля'], ['settings', 'Настройки']].map(([k, t]) => (
            <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); if (k === 'fields' && !fields.length) loadFields(); if (k === 'people') loadResps(); }}>{t}</button>
          ))}
        </div>
        <div className="search"><span style={{ color: '#7f93ad', fontSize: 12 }}>⌕</span><input ref={searchRef} placeholder="Поиск задачи  ( / )" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select className="mini" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="tree">Дерево</option><option value="start">По дате</option><option value="slack">По резерву</option><option value="progress">По готовности</option><option value="name">По алфавиту</option></select>
        <select className="mini" value={view.mode} onChange={(e) => setView({ ...view, mode: e.target.value })}>
          <option value="level">Даты: с людьми</option><option value="cpm">Даты: CPM</option><option value="plan">Даты: план</option></select>
        <div className={'tool' + (noPeople ? ' hot' : '')}><Sw amber on={noPeople} set={(v) => setPeople(v ? 0 : 100)}>Не учитывать людей</Sw></div>
        <div className={'tool' + (noPeople ? ' hot' : '')}><label>Люди</label><input type="range" min="0" max="100" step="5" value={view.people} onChange={(e) => setPeople(e.target.value)} /><span className="val" style={{ color: noPeople ? '#2fd07a' : '#f7b32b' }}>{view.people}%</span></div>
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
            <div className="chips">{[['all', 'Все'], ['crit', 'Критические'], ['work', 'В работе'], ['done', 'Готово'], ['zero', 'Не начаты']].map(([k, t]) => (
              <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{t}</button>))}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn sm" onClick={() => setCollapsed(new Set())}>Развернуть</button>
              <button className="btn sm" onClick={() => setCollapsed(new Set((ds ? ds.tasks : []).map((t) => t.id)))}>Свернуть</button></div>
            {treeData.hidden > 0 && <div className="hidden-note">Скрыто фильтрами: {treeData.hidden}<button onClick={showEverything}>Показать все</button></div>}
            <div className="muted">Перетащите задачу на другую — станет подзадачей; в нижнюю полосу — корневой.</div>
          </div>
          <div className="tree">
            {!ds && <div className="muted" style={{ padding: 12 }}>Загрузите базу и выберите проект.</div>}
            {rows.map(({ node, depth, kids, open: isOpen, rescued }, i) => {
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
                  {kids ? <button className="tog" onClick={(e) => { e.stopPropagation(); toggle(node.id); }}>{isOpen ? '−' : '+'}</button> : <span className="tog leaf">·</span>}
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
            <span>Задач: {ds ? ds.tasks.length : 0} · показано: {rows.filter((r) => !r.node.group).length}</span><span className="muted">сюда — в корень</span>
          </div>
        </aside>

        <main className="main">
          {err && <div className="ribbon err">Ошибка: {err}<button className="x" onClick={() => setErr('')}>×</button></div>}
          {msg && <div className="ribbon ok">{msg}<button className="x" onClick={() => setMsg('')}>×</button></div>}
          {upd && <div className="ribbon warn">Обновление: установлено {upd.current}, в релизе {upd.version} — {upd.has_update ? 'доступна новая версия' : 'версия актуальна'}
            {upd.has_update && <button className="btn sm cyan" style={{ marginLeft: 10 }} onClick={installUpdate}>Скачать</button>}
            <button className="x" onClick={() => setUpd(null)}>×</button></div>}

          {tab === 'plan' && <PlanTab plan={plan} ds={ds} rows={rows} view={view} meta={meta} stats={stats} overload={overload} noPeople={noPeople} openTask={openTask} openLink={openLink} ganttRef={ganttRef} />}
          {tab === 'works' && <WorksTab ds={ds} rows={rows} bulk={bulk} setBulk={setBulk} bulkDone={bulkDone} showEverything={showEverything} openTask={openTask} sel={sel} pick={pick} parentOf={parentOf} view={view} />}
          {tab === 'links' && ds && <LinksTab allLinks={allLinks} openLink={openLink} delLink={delLink} />}
          {tab === 'people' && <PeopleTab resps={resps} respQuery={respQuery} setRespQuery={setRespQuery} respForm={respForm} setRespForm={setRespForm} saveResp={saveResp} delResp={delResp} importResp={importResp} loadResps={() => run(loadResps)} respErr={respErr} setRespErr={setRespErr} overload={overload} allDays={allDays} setAllDays={setAllDays} dayRows={(plan && plan.conflicts) || []} cfg={cfg} busy={busy} openRespModal={openRespModal} />}
          {tab === 'fields' && <FieldsTab fields={fields} nf={nf} setNf={setNf} addField={addField} hideField={hideField} loadFields={loadFields} />}
          {tab === 'settings' && <SettingsTab cfg={cfg} setCfg={setCfg} secret={secret} setSecret={setSecret} busy={busy} projects={projects} save={() => run(async () => { await persist(); setSecret(''); toast({ text: 'Настройки сохранены', tone: 'ok' }); })} connect={() => run(async () => { await persist(); setSecret(''); const r = await call('basa.refresh'); setProjects(r.projects); if (r.projects.length) { const id = r.projects[0].id; setPid(id); setData(await call('basa.project', { id })); await loadResps(); setTab('plan'); } toast({ text: 'Подключено: проектов ' + r.projects.length, tone: 'ok' }); })} refresh={refresh} sync={doSync} />}
        </main>

        {selNode && <Drawer node={selNode} plan={plan} merged={merged} allLinks={allLinks} activeLinks={activeLinks} view={view} setPeople={setPeople}
          calc={calc} setCalc={setCalc} edit={edit} setEdit={setEdit} startEdit={startEdit} saveWork={saveWork} delWork={delWork}
          openTask={openTask} openLink={openLink} delLink={delLink} reparent={reparent} expandPath={expandPath} reveal={reveal}
          parentOf={parentOf} descendants={descendants} uniq={uniq} respNames={respNames} onRespModal={openRespModal}
          onClose={() => { setSel(null); setEdit(null); }} setTab={setTab} toast={toast} />}
      </div>

      {modal === 'task' && <TaskModal form={taskForm} setForm={setTaskForm} merged={merged} uniq={uniq} respNames={respNames} onRespModal={openRespModal} onCancel={() => { setModal(null); setTaskForm(null); }} onCreate={createTask} busy={busy} />}
      {modal === 'link' && <LinkModal form={linkForm} setForm={setLinkForm} merged={merged} onCancel={() => { setModal(null); setLinkForm(null); }} onAdd={addLink} busy={busy} />}
      {modal === 'resp' && <RespModal resps={resps} form={respForm} setForm={setRespForm} onSave={saveResp} onDelete={delResp} onImport={importResp} onClose={() => setModal(null)} err={respErr} clearErr={() => setRespErr('')} busy={busy} folder={cfg.basa_dir} />}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + (t.tone || '')}>{t.text}
            {t.action && <button onClick={() => { t.action.fn(); setToasts((x) => x.filter((i) => i.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}