import React, { useEffect, useState } from 'react';
import { api } from './api';
import Gantt from './components/Gantt.jsx';

export default function App() {
  const [tab, setTab] = useState('projects');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [resources, setResources] = useState([]);
  const [assigns, setAssigns] = useState([]);
  const [deps, setDeps] = useState([]);
  const [plan, setPlan] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [err, setErr] = useState('');

  const run = async (fn) => { try { setErr(''); await fn(); } catch (e) { setErr(e.message); } };
  const reload = async () => {
    const [p, r] = await Promise.all([api.get('/projects'), api.get('/resources')]);
    setProjects(p); setResources(r);
    if (!pid && p.length) setPid(p[0].id);
  };
  useEffect(() => { run(async () => { setMeta(await api.get('/meta')); await reload(); }); }, []);
  useEffect(() => {
    if (!pid) return;
    run(async () => {
      setTasks(await api.get('/tasks?project_id=' + pid));
      setAssigns(await api.get('/assignments'));
      setDeps(await api.get('/deps'));
      setPlan(await api.get('/plan/' + pid));
    });
  }, [pid]);
  useEffect(() => { if (tab === 'conflicts') run(async () => setConflicts(await api.get('/conflicts'))); }, [tab]);

  const tree = (parent = null, depth = 0) => projects.filter((p) => (p.parent_id || null) === parent)
    .map((p) => (
      <div key={p.id} style={{ paddingLeft: depth * 16 }}>
        <button className={p.id === pid ? 'primary' : ''} onClick={() => setPid(p.id)}>{p.name}</button>
        <span style={{ fontSize: 12, color: '#64748b' }}> срок {p.deadline} · приоритет {p.priority}</span>
        <button onClick={() => run(async () => { await api.del('/projects/' + p.id); await reload(); })}>✕</button>
        {tree(p.id, depth + 1)}
      </div>
    ));

  const F = ({ onSubmit, children }) => (
    <form className="row" onSubmit={(e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); run(async () => { await onSubmit(fd); e.target.reset(); }); }}>
      {children}
    </form>
  );

  return (
    <>
      <header>
        <b>Project Manager v{meta.version}</b>
        {['projects', 'plan', 'resources', 'conflicts'].map((t) => (
          <button key={t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>
            {{ projects: 'Проекты и задачи', plan: 'План и сроки', resources: 'Люди и отделы', conflicts: 'Пересечения' }[t]}
          </button>
        ))}
        <button onClick={() => run(async () => { await api.post('/seed'); await reload(); })}>Демо-данные</button>
      </header>
      <main>
        {err && <div className="card" style={{ borderColor: '#b91c1c' }}>Ошибка: {err}</div>}

        {tab === 'projects' && (
          <>
            <div className="card">
              <b>Проекты (дерево)</b>
              <F onSubmit={async (f) => { await api.post('/projects', { ...f, parent_id: f.parent_id || null, priority: Number(f.priority || 5) }); await reload(); }}>
                <input name="name" placeholder="Название" required />
                <input name="start_date" type="date" required />
                <input name="deadline" type="date" required />
                <input name="priority" type="number" min="0" max="10" defaultValue="5" style={{ width: 70 }} />
                <select name="parent_id"><option value="">— корневой —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <button className="primary">Создать проект</button>
              </F>
              {tree()}
            </div>
            {pid && (
              <div className="card">
                <b>Задачи проекта</b>
                <F onSubmit={async (f) => { await api.post('/tasks', { ...f, project_id: pid, duration_days: Number(f.duration_days), not_before: f.not_before || null }); setTasks(await api.get('/tasks?project_id=' + pid)); setPlan(await api.get('/plan/' + pid)); }}>
                  <input name="name" placeholder="Задача" required />
                  <select name="stage">{Object.entries(meta.stages).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input name="duration_days" type="number" min="1" defaultValue="5" style={{ width: 80 }} />
                  <input name="not_before" type="date" title="не ранее" />
                  <button className="primary">Добавить</button>
                </F>
                <table><thead><tr><th>Задача</th><th>Этап</th><th>Дн.</th><th>Исполнители</th><th></th></tr></thead>
                  <tbody>{tasks.map((t) => (
                    <tr key={t.id}><td>{t.name}</td><td>{meta.stages[t.stage]}</td><td>{t.duration_days}</td>
                      <td>{assigns.filter((a) => a.task_id === t.id).map((a) => (resources.find((r) => r.id === a.resource_id)?.name || a.resource_id) + ' (' + a.units + ')').join(', ')}</td>
                      <td><button onClick={() => run(async () => { await api.del('/tasks/' + t.id); setTasks(await api.get('/tasks?project_id=' + pid)); setPlan(await api.get('/plan/' + pid)); })}>✕</button></td></tr>
                  ))}</tbody></table>
                <div className="row" style={{ marginTop: 10 }}>
                  <F onSubmit={async (f) => { await api.post('/assignments', { task_id: Number(f.task_id), resource_id: Number(f.resource_id), units: Number(f.units) }); setAssigns(await api.get('/assignments')); setPlan(await api.get('/plan/' + pid)); }}>
                    <select name="task_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    <select name="resource_id">{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                    <input name="units" type="number" step="0.1" min="0.1" max="2" defaultValue="1" style={{ width: 70 }} />
                    <button>Назначить</button>
                  </F>
                </div>
                <div className="row">
                  <F onSubmit={async (f) => { await api.post('/deps', { pred_id: Number(f.pred_id), succ_id: Number(f.succ_id), type: f.type, lag: Number(f.lag || 0) }); setDeps(await api.get('/deps')); setPlan(await api.get('/plan/' + pid)); }}>
                    <select name="pred_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    <select name="type"><option>FS</option><option>SS</option><option>FF</option><option>SF</option></select>
                    <select name="succ_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    <input name="lag" type="number" defaultValue="0" style={{ width: 70 }} />
                    <button>Связать</button>
                  </F>
                </div>
                <div style={{ fontSize: 13, color: '#475569' }}>Связей: {deps.filter((d) => tasks.some((t) => t.id === d.pred_id)).length}</div>
              </div>
            )}
          </>
        )}

        {tab === 'plan' && plan && (
          <>
            <div className="card">
              <b>{plan.project?.name}</b><br />
              Финиш (CPM): {plan.finish_cpm} · с учётом ресурсов: <b>{plan.finish_leveled}</b> · жёсткий срок: {plan.deadline} ·{' '}
              {plan.deficit_days > 0 ? <span className="crit">опоздание {plan.deficit_days} дн.</span> : <span className="ok">в срок</span>}
              <div className="row" style={{ marginTop: 8 }}>
                <button onClick={() => run(async () => { await api.post('/plan/' + pid + '/apply'); setPlan(await api.get('/plan/' + pid)); })}>Зафиксировать выровненный план</button>
              </div>
            </div>
            <Gantt plan={plan} />
            <div className="card"><b>Сценарии «успеть в срок»</b>
              <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш, дн.</th><th>В срок?</th></tr></thead>
                <tbody>{(plan.scenarios || []).map((s) => <tr key={s.key}><td>{s.title}</td><td>{s.finish_date}</td><td>{s.gain_days}</td><td className={s.meets_deadline ? 'ok' : 'crit'}>{s.meets_deadline ? 'да' : 'нет'}</td></tr>)}</tbody></table>
            </div>
            <div className="card"><b>Рекомендации</b><ul>{(plan.suggestions || []).map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          </>
        )}

        {tab === 'resources' && (
          <div className="card">
            <b>Люди и отделы</b>
            <F onSubmit={async (f) => { await api.post('/resources', { ...f, capacity: Number(f.capacity || 1) }); setResources(await api.get('/resources')); }}>
              <input name="name" placeholder="ФИО / отдел" required />
              <select name="role">{Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <input name="department" placeholder="Отдел" />
              <input name="capacity" type="number" step="0.25" min="0.25" defaultValue="1" style={{ width: 80 }} title="ёмкость, ставок/день" />
              <button className="primary">Добавить</button>
            </F>
            <table><thead><tr><th>Имя</th><th>Специализация</th><th>Отдел</th><th>Ёмкость</th><th></th></tr></thead>
              <tbody>{resources.map((r) => <tr key={r.id}><td>{r.name}</td><td>{meta.roles[r.role]}</td><td>{r.department}</td><td>{r.capacity}</td>
                <td><button onClick={() => run(async () => { await api.del('/resources/' + r.id); setResources(await api.get('/resources')); })}>✕</button></td></tr>)}</tbody></table>
          </div>
        )}

        {tab === 'conflicts' && (
          <div className="card">
            <b>Пересечения проектов по людям (выровненный план)</b>
            <table><thead><tr><th>Дата</th><th>Ресурс</th><th>Роль</th><th>Загрузка</th><th>Ёмкость</th><th>Работы</th></tr></thead>
              <tbody>{conflicts.map((c, i) => <tr key={i}><td>{c.date}</td><td>{c.resource}</td><td>{c.role}</td><td className="crit">{c.load.toFixed(2)}</td><td>{c.capacity}</td><td>{c.items.join('; ')}</td></tr>)}</tbody></table>
            {!conflicts.length && <p className="ok">Пересечений нет.</p>}
          </div>
        )}
      </main>
    </>
  );
}
