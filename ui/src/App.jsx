import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as tree from './tree.js';

const call = (m, a) => {
  if (!window.pm) throw new Error('Файл открыт в браузере. Запустите приложение Project Manager.');
  return window.pm.invoke(m, a);
};
const D = 86400000;
const t0 = (s) => new Date(s + 'T00:00:00Z').getTime();
const clean = (s) => {
  const v = String(s == null ? '' : s);
  const r = v.replace(/^\s*(?:№\s*)?\d+(?:\.\d+)*[.)]?\s+/, '').trim();
  return r || v;
};
const ru = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : (iso || ''); };
const STAGE_HUE = {
  design: '#2f7dff', materials: '#a78bfa', procure_long: '#22d3ee', procure_short: '#38bdf8',
  manufacturing: '#f7b32b', assembly: '#fb923c', testing: '#f472b6', transport: '#94a3b8',
  installation: '#2fd07a', commissioning: '#4ade80', software: '#c084fc', acceptance: '#facc15'
};
const hue = (t) => STAGE_HUE[t.stage] || '#2f7dff';
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function Gantt({ plan, rows, view, innerRef }) {
  const ts = rows.filter((r) => r.node.level_start && r.node.level_end);
  if (!plan || !ts.length) return <div className="empty"><b>Нет работ с датами</b>Заполните «Начало план» и длительность — график построится автоматически.</div>;
  const min = Math.min(...ts.map((r) => t0(r.node.level_start)));
  const max = Math.max(...ts.map((r) => t0(r.node.level_end)), t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const dw = view.dayW, rh = view.rowH, L = view.labels ? 236 : 26;
  const W = Math.max(680, L + days * dw + 24), H = ts.length * rh + 34;
  const x = (s) => L + ((t0(s) - min) / D) * dw;
  const today = new Date().toISOString().slice(0, 10);
  const ticks = [];
  for (let i = 0; i < days; i += Math.max(1, Math.round(28 / dw) * 7)) ticks.push(i);
  return (
    <div className="gwrap">
      <svg ref={innerRef} width={W} height={H} style={{ display: 'block' }}>
        <defs>
          <linearGradient id="gbar" x1="0" x2="1">
            <stop offset="0" stopColor="#2f7dff" /><stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="#0a0f16" />
        {view.grid && ticks.map((i) => (
          <g key={i}>
            <line x1={L + i * dw} y1="18" x2={L + i * dw} y2={H} stroke="#1c2836" strokeWidth="1" />
            <text x={L + i * dw + 3} y="12" fontSize="9.5" fill="#6f849e">
              {new Date(min + i * D).toISOString().slice(8, 10)}.{new Date(min + i * D).toISOString().slice(5, 7)}
            </text>
          </g>
        ))}
        {t0(today) >= min && t0(today) <= max && (
          <line x1={x(today)} y1="16" x2={x(today)} y2={H} stroke="#22d3ee" strokeWidth="1.2" strokeDasharray="3 3" opacity=".8" />
        )}
        <line x1={x(plan.deadline)} y1="16" x2={x(plan.deadline)} y2={H} stroke="#ff4d5e" strokeWidth="1.4" strokeDasharray="6 4" />
        <text x={x(plan.deadline) - 4} y="12" fontSize="9.5" fill="#ff8a94" textAnchor="end">срок</text>
        {ts.map((r, i) => {
          const t = r.node, y = 22 + i * rh;
          const a = x(t.level_start), b = x(t.level_end) + dw;
          const w = Math.max(4, b - a);
          const bh = Math.max(8, rh - 12);
          return (
            <g key={t.id}>
              {view.labels && <text x={8 + r.depth * 11} y={y + bh / 2 + 4} fontSize="11" fill={t.critical ? '#ffb3ba' : '#b6c6dc'}>{clean(t.name).slice(0, 30)}</text>}
              <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill={t.critical ? '#ff4d5e' : hue(t)} opacity={t.progress >= 100 ? .5 : .92}>
                <title>{clean(t.name)} · {t.stage_ru || t.stage} · {t.level_start} → {t.level_end} · резерв {t.slack} дн.</title>
              </rect>
              <rect x={a} y={y} width={w * Math.min(1, (t.progress || 0) / 100)} height={bh} rx={Math.min(5, bh / 2)} fill="#ffffff" opacity=".22" />
              {t.critical && <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill="none" stroke="#ffd0d5" strokeWidth="1" />}
              {view.labels && dw * (t.duration_days || 1) > 26 && (
                <text x={b + 5} y={y + bh / 2 + 4} fontSize="9.5" fill="#7f93ad">{t.duration_days}д</text>
              )}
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
  const [sideOpen, setSideOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [toasts, setToasts] = useState([]);
  const [view, setView] = useState({ dayW: 13, rowH: 26, grid: true, labels: true, critOnly: false, showDone: true, accent: '#2f7dff' });
  const searchRef = useRef(null);
  const ganttRef = useRef(null);
  const timers = useRef([]);

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const toast = (t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x, { id, ...t }]);
    const h = setTimeout(() => setToasts((x) => x.filter((i) => i.id !== id)), t.action ? 7000 : 4200);
    timers.current.push(h);
  };

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { document.documentElement.style.setProperty('--accent', view.accent); }, [view.accent]);
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') { setSel(null); setEdit(null); }
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); searchRef.current && searchRef.current.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => { run(async () => {
    setMeta(await call('meta'));
    const st = await call('settings.get'); setCfg(st);
    if (!st.sync_user || !st.has_secret) { setMsg('Укажите логин и пароль внешнего приложения во вкладке «Настройки», затем «Обновить».'); return; }
    try { await call('basa.sync'); } catch (e) { setErr('Автосинхронизация: ' + e.message); }
    const l = await call('basa.refresh'); setProjects(l.projects);
    if (l.projects.length) { const id = l.projects[0].id; setPid(id); setData(await call('basa.project', { id })); }
  }); }, []);

  useEffect(() => {
    if (!pid) return;
    try {
      const raw = localStorage.getItem('pm.view.' + pid);
      if (raw) { const v = JSON.parse(raw); setFilter(v.filter || 'all'); setSort(v.sort || 'tree'); setTab(v.tab || 'plan'); setCollapsed(new Set(v.collapsed || [])); if (v.view) setView((x) => ({ ...x, ...v.view })); }
    } catch (e) {}
  }, [pid]);
  useEffect(() => {
    if (!pid) return;
    try { localStorage.setItem('pm.view.' + pid, JSON.stringify({ filter, sort, tab, collapsed: [...collapsed], view })); } catch (e) {}
  }, [pid, filter, sort, tab, collapsed, view]);

  const persist = async () => {
    const payload = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await call('settings.set', payload);
    setCfg(await call('settings.get'));
  };
  const refresh = () => run(async () => {
    await persist();
    const r = await call('basa.refresh'); setProjects(r.projects);
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); setData(await call('basa.project', { id })); }
    toast({ text: 'База загружена: проектов ' + r.projects.length, tone: 'ok' });
  });
  const doSync = () => run(async () => {
    const r = await call('basa.sync');
    setMsg('Принято из облака: ' + r.ops + ' · конфликтов: ' + r.conflicts + (r.pushed ? ' · ваши правки выгружены' : ' · выгружать нечего'));
    const l = await call('basa.refresh'); setProjects(l.projects);
    const id = pid || (l.projects[0] && l.projects[0].id);
    if (id) { setPid(id); setData(await call('basa.project', { id })); }
    toast({ text: r.pushed ? 'Синхронизировано, изменения в облаке' : 'Синхронизировано, облако актуально', tone: 'ok' });
  });
  const open = (id) => run(async () => { setPid(id); setSel(null); setEdit(null); setBulk(new Set()); setData(await call('basa.project', { id })); });

  const plan = data && data.plan, ds = data && data.dataset;

  const rows = useMemo(() => {
    if (!ds) return [];
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    let merged = ds.tasks.map((t) => Object.assign({}, t, byId.get(t.id) || {}));
    const pass = (t) => {
      if (!view.showDone && (t.progress || 0) >= 100) return false;
      if (view.critOnly && !t.critical) return false;
      if (filter === 'crit' && !t.critical) return false;
      if (filter === 'work' && !((t.progress || 0) > 0 && (t.progress || 0) < 100)) return false;
      if (filter === 'done' && (t.progress || 0) < 100) return false;
      if (filter === 'zero' && (t.progress || 0) > 0) return false;
      return true;
    };
    if (sort !== 'tree') {
      const arr = merged.filter(pass);
      const cmp = {
        start: (a, b) => String(a.level_start || a.start_plan || '9').localeCompare(String(b.level_start || b.start_plan || '9')),
        slack: (a, b) => (a.slack == null ? 9999 : a.slack) - (b.slack == null ? 9999 : b.slack),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0),
        name: (a, b) => clean(a.name).localeCompare(clean(b.name), 'ru')
      }[sort];
      arr.sort(cmp);
      return arr.map((n) => ({ node: n, depth: 0, kids: false, open: false }));
    }
    const keep = new Set();
    const mark = (n) => { keep.add(n.id); };
    merged.filter(pass).forEach(mark);
    const roots = tree.build(merged);
    const prune = (nodes) => nodes.filter((n) => keep.has(n.id) || n.children.some((c) => keep.has(c.id)) || (n.agg && n.agg.kids));
    const flat = tree.flatten(roots, collapsed, query);
    return flat.filter((r) => (r.kids ? true : pass(r.node)) && (!query || true));
  }, [ds, plan, collapsed, query, filter, sort, view.showDone, view.critOnly]);

  const selNode = useMemo(() => {
    if (!ds || !sel) return null;
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    const t = ds.tasks.find((x) => x.id === sel);
    return t ? Object.assign({}, t, byId.get(t.id) || {}) : null;
  }, [ds, plan, sel]);

  const toggle = (id) => { const c = new Set(collapsed); c.has(id) ? c.delete(id) : c.add(id); setCollapsed(c); };
  const startEdit = () => setEdit({
    number: selNode.number,
    patch: {
      name: clean(selNode.raw_name || selNode.name), responsible: selNode.responsible || '', status: selNode.status || '',
      progress: selNode.progress || 0, start_plan: ru(selNode.start_plan), duration_qty: selNode.duration_days || 1, duration_unit: 'Рабочие дни'
    }
  });
  const saveWork = () => run(async () => {
    const num = edit.number, patch = edit.patch;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => String(t.number) === String(num) ? { ...t, ...patch, name: patch.name } : t) } }));
    setEdit(null);
    await call('basa.update', { project: pid, number: num, patch });
    setData(await call('basa.project', { id: pid }));
    toast({ text: 'Работа сохранена. Нажмите «Синхронизировать».', tone: 'ok' });
  });
  const delWork = () => {
    const node = selNode, snapshot = data;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.filter((t) => t.id !== node.id) } }));
    setSel(null); setEdit(null);
    const h = setTimeout(async () => {
      try { await call('basa.delete', { project: pid, number: node.number }); setData(await call('basa.project', { id: pid })); }
      catch (e) { setData(snapshot); setErr(e.message); }
    }, 6500);
    timers.current.push(h);
    toast({ text: 'Удалено: ' + clean(node.name), tone: 'warn', action: { label: 'Отменить', fn: () => { clearTimeout(h); setData(snapshot); toast({ text: 'Удаление отменено', tone: 'ok' }); } } });
  };
  const bulkDone = () => run(async () => {
    const ids = [...bulk]; if (!ids.length) return;
    const snapshot = data;
    setData((d) => ({ ...d, dataset: { ...d.dataset, tasks: d.dataset.tasks.map((t) => ids.includes(t.id) ? { ...t, progress: 100, status: 'Выполнено' } : t) } }));
    setBulk(new Set());
    try {
      for (const id of ids) { const t = ds.tasks.find((x) => x.id === id); if (t) await call('basa.update', { project: pid, number: t.number, patch: { progress: 100, status: 'Выполнено' } }); }
      setData(await call('basa.project', { id: pid }));
      toast({ text: 'Отмечено выполненных: ' + ids.length, tone: 'ok' });
    } catch (e) { setData(snapshot); setErr(e.message); }
  });
  const loadFields = () => run(async () => setFields(await call('basa.fields')));
  const addField = () => run(async () => {
    await call('basa.field.add', nf);
    setNf({ key: '', label: '', type: 'text', options: '', width: 120 });
    await loadFields();
    if (pid) setData(await call('basa.project', { id: pid }));
    toast({ text: 'Поле создано. Синхронизируйте и перезапустите «База».', tone: 'ok' });
  });
  const hideField = (id) => run(async () => { await call('basa.field.hide', { id }); await loadFields(); toast({ text: 'Поле скрыто', tone: 'warn' }); });
  const checkUpdate = () => run(async () => setUpd(await call('update.check')));
  const installUpdate = () => run(async () => { const r = await call('update.install', upd); toast({ text: r.message, tone: 'ok' }); });

  const exportCsv = () => {
    if (!ds) return;
    const head = '№;Работа;Вид;Подпроект;Ответственный;Начало;Окончание;Дни;Готовность;Статус;Резерв';
    const body = rows.filter((r) => !r.kids).map(({ node: t }) => [t.number, clean(t.name), t.work_type || '', t.subproject || '', t.responsible || '', t.start_plan || '', t.end_plan || '', t.duration_days || '', t.progress || 0, t.status || '', t.slack == null ? '' : t.slack].join(';'));
    download('works.csv', '\ufeff' + [head, ...body].join('\n'), 'text/csv;charset=utf-8');
    toast({ text: 'Выгружено строк: ' + body.length, tone: 'ok' });
  };
  const exportSvg = () => {
    if (!ganttRef.current) return;
    download('gantt.svg', new XMLSerializer().serializeToString(ganttRef.current), 'image/svg+xml');
    toast({ text: 'Диаграмма сохранена в SVG', tone: 'ok' });
  };
  const resetView = () => { setView({ dayW: 13, rowH: 26, grid: true, labels: true, critOnly: false, showDone: true, accent: '#2f7dff' }); setFilter('all'); setSort('tree'); setQuery(''); setCollapsed(new Set()); toast({ text: 'Вид сброшен' }); };

  const stats = useMemo(() => {
    const t = (plan && plan.tasks) || [];
    const done = t.filter((x) => (x.progress || 0) >= 100).length;
    const work = t.filter((x) => (x.progress || 0) > 0 && (x.progress || 0) < 100).length;
    const avg = t.length ? Math.round(t.reduce((a, b) => a + (b.progress || 0), 0) / t.length) : 0;
    return { total: t.length, done, work, avg, crit: (plan && plan.critical_path || []).length, conflicts: (plan && plan.conflicts || []).length };
  }, [plan]);

  const Sw = ({ on, set, children }) => (
    <span className={'sw' + (on ? ' on' : '')} onClick={() => set(!on)} role="switch" aria-checked={on} tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(!on); } }}>
      <i />{children}
    </span>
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
          <button className="btn sm" onClick={() => setSideOpen(!sideOpen)} title="Показать/скрыть дерево">{sideOpen ? '◀ Дерево' : '▶ Дерево'}</button>
        </div>
        <div className="acts">
          <button className="btn" onClick={refresh} disabled={busy}>Обновить</button>
          <button className={'btn primary' + (busy ? ' busy' : '')} onClick={doSync} disabled={busy}>Синхронизировать</button>
          <button className="btn" onClick={checkUpdate} disabled={busy}>Обновление</button>
        </div>
      </header>

      <div className="strip">
        <div className="tabs">
          {[['plan', 'План'], ['works', 'Работы'], ['people', 'Люди'], ['fields', 'Поля'], ['settings', 'Настройки']].map(([k, t]) => (
            <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); if (k === 'fields' && !fields.length) loadFields(); }}>{t}</button>
          ))}
        </div>
        <div className="search">
          <span style={{ color: '#7f93ad', fontSize: 12 }}>⌕</span>
          <input ref={searchRef} placeholder="Поиск работы  ( / )" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="mini" value={sort} onChange={(e) => setSort(e.target.value)} title="Сортировка">
          <option value="tree">Дерево</option><option value="start">По дате</option><option value="slack">По резерву</option><option value="progress">По готовности</option><option value="name">По алфавиту</option>
        </select>
        <div className="tool"><label>Масштаб</label><input type="range" min="6" max="34" value={view.dayW} onChange={(e) => setView({ ...view, dayW: +e.target.value })} /><span className="val">{view.dayW}</span></div>
        <div className="tool"><label>Строки</label><input type="range" min="18" max="42" value={view.rowH} onChange={(e) => setView({ ...view, rowH: +e.target.value })} /><span className="val">{view.rowH}</span></div>
        <div className="tool"><Sw on={view.grid} set={(v) => setView({ ...view, grid: v })}>Сетка</Sw></div>
        <div className="tool"><Sw on={view.labels} set={(v) => setView({ ...view, labels: v })}>Подписи</Sw></div>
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
            <div className="side-t"><b>Дерево работ</b><span className="muted">{rows.filter((r) => !r.kids).length}</span></div>
            <div className="chips">
              {[['all', 'Все'], ['crit', 'Критические'], ['work', 'В работе'], ['done', 'Готово'], ['zero', 'Не начаты']].map(([k, t]) => (
                <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{t}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn sm" onClick={() => setCollapsed(new Set())}>Развернуть</button>
              <button className="btn sm" onClick={() => setCollapsed(new Set((ds ? ds.tasks : []).map((t) => t.id)))}>Свернуть</button>
            </div>
          </div>
          <div className="tree">
            {!ds && <div className="muted" style={{ padding: 12 }}>Загрузите базу и выберите проект.</div>}
            {rows.map(({ node, depth, kids, open }, i) => {
              const pct = node.agg && node.agg.kids ? node.agg.progress : (node.progress || 0);
              const color = node.critical ? '#ff4d5e' : pct >= 100 ? '#2fd07a' : hue(node);
              return (
                <div key={node.id} className={'row' + (sel === node.id ? ' on' : '') + (kids ? ' grp' : '')}
                  style={{ paddingLeft: 8 + depth * 13, animationDelay: Math.min(i * 12, 260) + 'ms' }}
                  onClick={() => { setSel(node.id); setEdit(null); }}>
                  {kids ? <button className="tog" onClick={(e) => { e.stopPropagation(); toggle(node.id); }}>{open ? '−' : '+'}</button> : <span className="tog leaf">·</span>}
                  <span className="dot" style={{ background: color, color }} />
                  <span className="nm" title={clean(node.name)}>{clean(node.name)}</span>
                  <span className="pct">{pct}%</span>
                  <span className="bar"><i style={{ width: pct + '%' }} /></span>
                </div>
              );
            })}
          </div>
          <div className="side-f"><span>Работ: {ds ? ds.tasks.length : 0}</span><span>Связей: {ds ? ds.deps.length : 0}</span></div>
        </aside>

        <main className="main">
          {err && <div className="ribbon err">Ошибка: {err}<button className="x" onClick={() => setErr('')}>×</button></div>}
          {msg && <div className="ribbon ok">{msg}<button className="x" onClick={() => setMsg('')}>×</button></div>}
          {upd && (
            <div className="ribbon warn">
              Обновление: установлено {upd.current}, в релизе {upd.version} — {upd.has_update ? 'доступна новая версия' : 'версия актуальна'}
              {upd.has_update && <button className="btn sm cyan" style={{ marginLeft: 10 }} onClick={installUpdate}>Скачать</button>}
              <button className="x" onClick={() => setUpd(null)}>×</button>
            </div>
          )}

          {tab === 'plan' && (plan ? (
            <>
              <div className="kpis">
                <div className="kpi" style={{ '--k': '#2f7dff' }}><u>Финиш с людьми</u><b>{plan.finish_leveled}</b><s>CPM: {plan.finish_cpm}</s>
                  <div className="spark">{[6, 9, 12, 8, 14, 11, 16, 10].map((h, i) => <i key={i} style={{ height: h + 'px' }} />)}</div></div>
                <div className="kpi" style={{ '--k': plan.deficit_days > 0 ? '#ff4d5e' : '#2fd07a' }}><u>Срок проекта</u><b>{plan.deadline}</b>
                  <s style={{ color: plan.deficit_days > 0 ? '#ffb3ba' : '#a9f0cb' }}>{plan.deficit_days > 0 ? 'опоздание ' + plan.deficit_days + ' дн.' : 'в срок'}</s></div>
                <div className="kpi" style={{ '--k': '#22d3ee' }}><u>Готовность</u><b>{stats.avg}%</b><s>{stats.done} из {stats.total} завершено</s>
                  <div className="prog" style={{ marginTop: 8 }}><i style={{ width: stats.avg + '%' }} /></div></div>
                <div className="kpi" style={{ '--k': '#f7b32b' }}><u>Критический путь</u><b>{stats.crit}</b><s>работ без резерва</s></div>
                <div className="kpi" style={{ '--k': '#a78bfa' }}><u>Пересечения людей</u><b>{stats.conflicts}</b><s>дней с перегрузкой</s></div>
              </div>
              <div className="card">
                <h3>Диаграмма Ганта</h3>
                <div className="legend">
                  {Object.entries(meta.stages || {}).slice(0, 12).map(([k, v]) => (
                    <span key={k}><i style={{ background: STAGE_HUE[k] || '#2f7dff' }} />{v}</span>
                  ))}
                  <span><i style={{ background: '#ff4d5e' }} />критический путь</span>
                  <span><i style={{ background: '#22d3ee' }} />сегодня</span>
                </div>
                <Gantt plan={plan} rows={rows} view={view} innerRef={ganttRef} />
              </div>
              <div className="grid2">
                <div className="card"><h3>Сценарии «успеть в срок»</h3>
                  <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш</th><th>Итог</th></tr></thead><tbody>
                    {(plan.scenarios || []).map((x) => (
                      <tr key={x.key}><td>{x.title}</td><td>{x.finish_date}</td><td>−{x.gain_days} дн.</td>
                        <td><span className={'tag ' + (x.meets_deadline ? 'done' : 'crit')}>{x.meets_deadline ? 'в срок' : 'не успеть'}</span></td></tr>
                    ))}
                  </tbody></table>
                </div>
                <div className="card"><h3>Рекомендации</h3>
                  <ul className="list">{(plan.suggestions || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                  <p className="muted">Источник данных: {ds ? ds.source : '—'}</p>
                </div>
              </div>
            </>
          ) : <div className="empty"><b>Проект не выбран</b>Нажмите «Обновить», чтобы загрузить базу из облака Mail.</div>)}

          {tab === 'works' && ds && (
            <>
              {bulk.size > 0 && (
                <div className="bulk">Выбрано: {bulk.size}
                  <button className="btn sm cyan" onClick={bulkDone}>Отметить выполненными</button>
                  <button className="btn sm" onClick={() => setBulk(new Set())}>Снять выделение</button>
                </div>
              )}
              <div className="card"><h3>Работы проекта</h3>
                <div style={{ maxHeight: '58vh', overflow: 'auto' }}>
                  <table><thead><tr>
                    <th style={{ width: 30 }}><input type="checkbox" checked={bulk.size > 0 && bulk.size === rows.filter((r) => !r.kids).length}
                      onChange={(e) => setBulk(e.target.checked ? new Set(rows.filter((r) => !r.kids).map((r) => r.node.id)) : new Set())} /></th>
                    <th>Работа</th><th>Вид</th><th>Начало</th><th>Окончание</th><th>Дни</th><th>Готовность</th><th>Ответственный</th><th>Резерв</th>
                  </tr></thead><tbody>
                    {rows.filter((r) => !r.kids).map(({ node: t }) => (
                      <tr key={t.id} className={sel === t.id ? 'on' : ''} onClick={() => { setSel(t.id); setEdit(null); }} style={{ cursor: 'pointer' }}>
                        <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={bulk.has(t.id)}
                          onChange={(e) => { const c = new Set(bulk); e.target.checked ? c.add(t.id) : c.delete(t.id); setBulk(c); }} /></td>
                        <td style={{ color: '#e9f0fa' }}>{clean(t.name)}</td>
                        <td>{t.work_type || '—'}</td><td>{ru(t.start_plan) || '—'}</td><td>{ru(t.end_plan) || '—'}</td>
                        <td>{t.duration_days || '—'}</td>
                        <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="prog"><i style={{ width: (t.progress || 0) + '%' }} /></div><span className="muted">{t.progress || 0}%</span></div></td>
                        <td>{t.responsible || '—'}</td>
                        <td><span className={'tag ' + (t.critical ? 'crit' : '')}>{t.slack == null ? '—' : t.slack + ' дн.'}</span></td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              </div>
            </>
          )}

          {tab === 'people' && ds && (
            <div className="grid2">
              <div className="card"><h3>Ответственные</h3>
                <table><thead><tr><th>Имя</th><th>Специализация</th><th>Должность</th></tr></thead><tbody>
                  {ds.resources.map((r) => <tr key={r.id}><td style={{ color: '#e9f0fa' }}>{r.name}</td><td>{(meta.roles || {})[r.role] || r.role}</td><td>{r.department || '—'}</td></tr>)}
                </tbody></table>
              </div>
              <div className="card"><h3>Пересечения по людям</h3>
                {(plan && plan.conflicts || []).length ? (
                  <table><thead><tr><th>Дата</th><th>Кто</th><th>Загрузка</th><th>Работы</th></tr></thead><tbody>
                    {plan.conflicts.map((c, i) => <tr key={i}><td>{c.date}</td><td>{c.name}</td><td><span className="tag crit">{c.units.toFixed(2)} / {c.capacity}</span></td><td className="muted">{c.tasks.join('; ')}</td></tr>)}
                  </tbody></table>
                ) : <div className="empty"><b>Пересечений нет</b>Загрузка людей укладывается в ёмкость.</div>}
              </div>
            </div>
          )}

          {tab === 'fields' && (
            <div className="card"><h3>Пользовательские поля</h3>
              <table><thead><tr><th>Ключ</th><th>Название</th><th>Тип</th><th>Статус</th><th></th></tr></thead><tbody>
                {fields.map((f) => (
                  <tr key={f.id}><td className="muted">{f.key}</td><td style={{ color: '#e9f0fa' }}>{f.label}</td><td>{f.type}</td>
                    <td><span className={'tag ' + (f.visible ? 'done' : '')}>{f.visible ? 'видимо' : 'скрыто'}</span></td>
                    <td>{f.visible ? <button className="btn sm danger" onClick={() => hideField(f.id)}>Скрыть</button> : null}</td></tr>
                ))}
                {!fields.length && <tr><td colSpan="5" className="muted">Полей пока нет — создайте первое ниже.</td></tr>}
              </tbody></table>
              <div className="two" style={{ marginTop: 14 }}>
                <div className="fld"><label>Ключ (латиница)</label><input className="inp" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} placeholder="site_ready" /></div>
                <div className="fld"><label>Название</label><input className="inp" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} placeholder="Готовность площадки" /></div>
                <div className="fld"><label>Тип</label>
                  <select className="inp" value={nf.type} onChange={(e) => setNf({ ...nf, type: e.target.value })}>
                    <option value="text">текст</option><option value="int">целое</option><option value="float">число</option><option value="date">дата</option><option value="bool">да/нет</option><option value="list">список</option>
                  </select></div>
                <div className="fld"><label>Ширина, px</label><input className="inp" type="number" value={nf.width} onChange={(e) => setNf({ ...nf, width: +e.target.value })} /></div>
              </div>
              {nf.type === 'list' && <div className="fld"><label>Значения (JSON)</label><input className="inp" value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} placeholder='["Готово","Частично","Нет"]' /></div>}
              <div className="drow"><button className="btn primary" onClick={addField}>Создать поле</button><button className="btn" onClick={loadFields}>Обновить список</button></div>
              <p className="muted" style={{ marginTop: 10 }}>Поле создаётся в локальной базе и реестре pm_fields. После синхронизации колонка появится в «Управлении проектами» при его следующем запуске.</p>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid2">
              <div className="card"><h3>Облако Mail</h3>
                <div className="fld"><label>Логин</label><input className="inp" value={cfg.sync_user} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} placeholder="name@mail.ru" /></div>
                <div className="fld"><label>Пароль внешнего приложения</label><input className="inp" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён' : 'из Mail ID'} /></div>
                <div className="two">
                  <div className="fld"><label>Папка базы</label><input className="inp" value={cfg.basa_dir} onChange={(e) => setCfg({ ...cfg, basa_dir: e.target.value })} /></div>
                  <div className="fld"><label>Имя устройства</label><input className="inp" value={cfg.device_name} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} /></div>
                </div>
                <div className="drow"><button className="btn primary" onClick={() => run(async () => { await persist(); setSecret(''); toast({ text: 'Настройки сохранены', tone: 'ok' }); })}>Сохранить</button>
                  <button className="btn" onClick={refresh}>Загрузить базу</button></div>
              </div>
              <div className="card"><h3>Как это работает</h3>
                <ul className="list">
                  <li>База читается из <b>{cfg.basa_dir}/projects.db.gz</b> — той же, что использует «Управление проектами».</li>
                  <li>Правки сохраняются локально и уходят в облако по кнопке «Синхронизировать».</li>
                  <li>Конфликты решаются по времени правки: побеждает более свежая запись.</li>
                  <li>Удаление можно отменить в течение 6 секунд после действия.</li>
                  <li>Клавиши: <b>/</b> — поиск, <b>Esc</b> — закрыть карточку.</li>
                </ul>
                <p className="muted">Пароль хранится только на этом устройстве в защищённом хранилище.</p>
              </div>
            </div>
          )}
        </main>
      </div>

      {selNode && (
        <div className="drawer">
          <h2>{clean(selNode.name)}</h2>
          <div className="sub">№ {selNode.number} · {selNode.work_type || selNode.stage_ru || 'работа'} · {selNode.subproject || 'без подпроекта'}</div>
          <div className="meta">
            <u>План</u><span>{ru(selNode.start_plan) || '—'} → {ru(selNode.end_plan) || '—'}</span>
            <u>Расчёт</u><span>{selNode.level_start || '—'} → {selNode.level_end || '—'}</span>
            <u>Факт</u><span>{ru(selNode.start_fact) || '—'} → {ru(selNode.end_fact) || '—'}</span>
            <u>Резерв</u><span style={{ color: selNode.critical ? '#ffb3ba' : '#a9f0cb' }}>{selNode.slack == null ? '—' : selNode.slack + ' дн.'}</span>
            <u>Ответственный</u><span>{selNode.responsible || '—'}</span>
          </div>
          {!edit ? (
            <div className="drow">
              <button className="btn primary" onClick={startEdit}>Изменить</button>
              <button className="btn danger" onClick={delWork}>Удалить</button>
              <button className="btn" onClick={() => setSel(null)}>Закрыть</button>
            </div>
          ) : (
            <>
              <div className="fld"><label>Наименование</label><input className="inp" value={edit.patch.name} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, name: e.target.value } })} /></div>
              <div className="two">
                <div className="fld"><label>Ответственный</label><input className="inp" value={edit.patch.responsible} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, responsible: e.target.value } })} /></div>
                <div className="fld"><label>Статус</label><input className="inp" value={edit.patch.status} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, status: e.target.value } })} /></div>
              </div>
              <div className="fld"><label>Готовность: {edit.patch.progress}%</label>
                <input className="rng" type="range" min="0" max="100" step="5" value={edit.patch.progress} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, progress: +e.target.value } })} /></div>
              <div className="two">
                <div className="fld"><label>Начало (ДД.ММ.ГГГГ)</label><input className="inp" value={edit.patch.start_plan} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, start_plan: e.target.value } })} placeholder="15.01.2026" /></div>
                <div className="fld"><label>Длительность</label><input className="inp" type="number" min="0" value={edit.patch.duration_qty} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_qty: +e.target.value } })} /></div>
              </div>
              <div className="fld"><label>Единица</label>
                <select className="inp" value={edit.patch.duration_unit} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_unit: e.target.value } })}>
                  <option>Календарные дни</option><option>Рабочие дни</option><option>Недели</option>
                </select></div>
              <div className="drow"><button className="btn primary" onClick={saveWork}>Сохранить</button><button className="btn" onClick={() => setEdit(null)}>Отмена</button></div>
            </>
          )}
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