import React, { useEffect, useState } from 'react';
const call = (m, a) => window.pm.invoke(m, a);
const D = 86400000;
const t0 = (s) => new Date(s + 'T00:00:00Z').getTime();

function Gantt({ plan }) {
  if (!plan || !plan.tasks || !plan.tasks.length) return <div className="card">Задач пока нет</div>;
  const ts = plan.tasks;
  const min = Math.min(...ts.map((t) => t0(t.level_start)));
  const max = Math.max(...ts.map((t) => t0(t.level_end)), t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const W = Math.max(760, days * 13), RH = 24, L = 250, H = ts.length * RH + 30;
  const x = (s) => L + ((t0(s) - min) / D) * ((W - L) / days);
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <b>Диаграмма Ганта</b> — красный: критический путь, пунктир: жёсткий срок
      <svg width={W} height={H}>
        <line x1={x(plan.deadline)} y1={0} x2={x(plan.deadline)} y2={H} stroke="#b91c1c" strokeDasharray="5 4" />
        {ts.map((t, i) => {
          const y = i * RH + 16, a = x(t.level_start), b = x(t.level_end) + (W - L) / days;
          return (
            <g key={t.id}>
              <text x={4} y={y + 14} fontSize="12">{t.name.slice(0, 32)}</text>
              <rect x={a} y={y + 3} width={Math.max(3, b - a)} height={RH - 9} rx="3" fill={t.critical ? '#dc2626' : '#2563eb'}>
                <title>{t.stage_ru + ' | ' + t.level_start + ' → ' + t.level_end + ' | резерв ' + t.slack + ' дн.'}</title>
              </rect>
              <text x={b + 4} y={y + 14} fontSize="10" fill="#475569">{t.duration_days}д</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('projects');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [resources, setResources] = useState([]);
  const [assigns, setAssigns] = useState([]);
  const [plan, setPlan] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [cfg, setCfg] = useState({ sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_folder: '', sync_interval: '15', device_name: '' });
  const [secret, setSecret] = useState('');
  const [pid, setPid] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const run = async (fn) => { try { setErr(''); await fn(); } catch (e) { setErr(e.message); } };
  const reload = async () => {
    const p = await call('projects.list'); setProjects(p);
    setResources(await call('resources.list'));
    setAssigns(await call('assignments.list'));
    const id = pid || (p.length ? p[0].id : null);
    if (id) { setPid(id); setTasks(await call('tasks.list', { project_id: id })); setPlan(await call('plan', { id })); }
  };
  const openProject = async (id) => run(async () => { setPid(id); setTasks(await call('tasks.list', { project_id: id })); setPlan(await call('plan', { id })); });

  useEffect(() => {
    run(async () => { setMeta(await call('meta')); setCfg(await call('settings.get')); await reload(); });
    window.pm.on('pm:tab', (t) => setTab(t));
    window.pm.on('pm:sync', (r) => { setMsg('Синхронизация: принято ' + r.applied + ', отправлено ' + r.pushed); run(reload); });
    window.pm.on('pm:error', (e) => setErr(e));
  }, []);
  useEffect(() => { if (tab === 'people') run(async () => setConflicts(await call('conflicts'))); }, [tab]);

  const F = ({ onSubmit, children }) => (
    <form className="row" onSubmit={(e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); run(async () => { await onSubmit(fd); e.target.reset(); }); }}>{children}</form>
  );
  const tree = (parent = null, depth = 0) => projects.filter((p) => (p.parent_id || null) === parent).map((p) => (
    <div key={p.id} style={{ paddingLeft: depth * 16, marginTop: 4 }}>
      <button className={p.id === pid ? 'primary' : ''} onClick={() => openProject(p.id)}>{p.name}</button>
      <span className="muted"> срок {p.deadline} · приоритет {p.priority} </span>
      <button onClick={() => run(async () => { await call('projects.del', { id: p.id }); await reload(); })}>✕</button>
      {tree(p.id, depth + 1)}
    </div>
  ));
  const persist = async () => {
    const payload = { sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_folder: cfg.sync_folder, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await call('settings.set', payload);
    setCfg(await call('settings.get'));
  };
  const saveCfg = async () => run(async () => { await persist(); setSecret(''); setMsg('Настройки сохранены на этом устройстве'); });

  return (
    <>
      <header>
        <b>Project Manager v{meta.version}</b>
        {[['projects', 'Проекты и задачи'], ['plan', 'План и сроки'], ['people', 'Люди и пересечения'], ['settings', 'Синхронизация']].map(([k, t]) => (
          <button key={k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>{t}</button>
        ))}
        <button onClick={() => run(async () => { await call('seed'); await reload(); })}>Демо-данные</button>
        <button onClick={() => run(async () => { const r = await call('sync.now'); setMsg('Принято ' + r.applied + ', отправлено ' + r.pushed); await reload(); })}>Синхронизировать</button>
      </header>
      <main>
        {err && <div className="card err">Ошибка: {err}</div>}
        {msg && <div className="card ok">{msg}</div>}

        {tab === 'projects' && (
          <>
            <div className="card">
              <b>Проекты (дерево)</b>
              <F onSubmit={async (f) => { await call('projects.save', { row: { name: f.name, start_date: f.start_date, deadline: f.deadline, priority: Number(f.priority || 5), parent_id: f.parent_id || null } }); await reload(); }}>
                <input name="name" placeholder="Название" required />
                <input name="start_date" type="date" required />
                <input name="deadline" type="date" required />
                <input name="priority" type="number" min="0" max="10" defaultValue="5" style={{ width: 70 }} />
                <select name="parent_id"><option value="">— корневой —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <button className="primary">Создать</button>
              </F>
              {tree()}
            </div>
            {pid && (
              <div className="card">
                <b>Задачи</b>
                <F onSubmit={async (f) => { await call('tasks.save', { row: { project_id: pid, name: f.name, stage: f.stage, duration_days: Number(f.duration_days), not_before: f.not_before || null } }); await openProject(pid); }}>
                  <input name="name" placeholder="Задача" required />
                  <select name="stage">{Object.entries(meta.stages).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input name="duration_days" type="number" min="1" defaultValue="5" style={{ width: 80 }} />
                  <input name="not_before" type="date" title="не ранее" />
                  <button className="primary">Добавить</button>
                </F>
                <table><thead><tr><th>Задача</th><th>Этап</th><th>Дн.</th><th>Исполнители</th><th></th></tr></thead><tbody>
                  {tasks.map((t) => (
                    <tr key={t.id}><td>{t.name}</td><td>{meta.stages[t.stage]}</td><td>{t.duration_days}</td>
                      <td>{assigns.filter((a) => a.task_id === t.id).map((a) => ((resources.find((r) => r.id === a.resource_id) || {}).name || '?') + ' (' + a.units + ')').join(', ')}</td>
                      <td><button onClick={() => run(async () => { await call('tasks.del', { id: t.id }); await openProject(pid); })}>✕</button></td></tr>
                  ))}
                </tbody></table>
                <F onSubmit={async (f) => { await call('assignments.save', { row: { task_id: f.task_id, resource_id: f.resource_id, units: Number(f.units) } }); await openProject(pid); }}>
                  <select name="task_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                  <select name="resource_id">{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                  <input name="units" type="number" step="0.1" min="0.1" max="2" defaultValue="1" style={{ width: 70 }} />
                  <button>Назначить</button>
                </F>
                <F onSubmit={async (f) => { await call('deps.save', { row: { pred_id: f.pred_id, succ_id: f.succ_id, type: f.type, lag: Number(f.lag || 0) } }); await openProject(pid); }}>
                  <select name="pred_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                  <select name="type"><option>FS</option><option>SS</option><option>FF</option><option>SF</option></select>
                  <select name="succ_id">{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                  <input name="lag" type="number" defaultValue="0" style={{ width: 70 }} />
                  <button>Связать</button>
                </F>
              </div>
            )}
          </>
        )}

        {tab === 'plan' && plan && (
          <>
            <div className="card">
              <b>{plan.project.name}</b><br />
              Финиш (CPM): {plan.finish_cpm} · с учётом людей: <b>{plan.finish_leveled}</b> · срок: {plan.deadline} ·{' '}
              {plan.deficit_days > 0 ? <span className="crit">опоздание {plan.deficit_days} дн.</span> : <span className="ok">в срок</span>}
            </div>
            <Gantt plan={plan} />
            <div className="card"><b>Сценарии «успеть в срок»</b>
              <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш</th><th>В срок?</th></tr></thead><tbody>
                {plan.scenarios.map((s) => <tr key={s.key}><td>{s.title}</td><td>{s.finish_date}</td><td>{s.gain_days} дн.</td><td className={s.meets_deadline ? 'ok' : 'crit'}>{s.meets_deadline ? 'да' : 'нет'}</td></tr>)}
              </tbody></table>
            </div>
            <div className="card"><b>Рекомендации</b><ul>{plan.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          </>
        )}

        {tab === 'people' && (
          <>
            <div className="card"><b>Люди и отделы</b>
              <F onSubmit={async (f) => { await call('resources.save', { row: { name: f.name, role: f.role, department: f.department, capacity: Number(f.capacity || 1) } }); await reload(); }}>
                <input name="name" placeholder="ФИО" required />
                <select name="role">{Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <input name="department" placeholder="Отдел" />
                <input name="capacity" type="number" step="0.25" min="0.25" defaultValue="1" style={{ width: 80 }} />
                <button className="primary">Добавить</button>
              </F>
              <table><thead><tr><th>Имя</th><th>Специализация</th><th>Отдел</th><th>Ёмкость</th><th></th></tr></thead><tbody>
                {resources.map((r) => <tr key={r.id}><td>{r.name}</td><td>{meta.roles[r.role]}</td><td>{r.department}</td><td>{r.capacity}</td>
                  <td><button onClick={() => run(async () => { await call('resources.del', { id: r.id }); await reload(); })}>✕</button></td></tr>)}
              </tbody></table>
            </div>
            <div className="card"><b>Пересечения проектов</b>
              <table><thead><tr><th>Дата</th><th>Кто</th><th>Роль</th><th>Загрузка</th><th>Ёмкость</th><th>Работы</th></tr></thead><tbody>
                {conflicts.map((c, i) => <tr key={i}><td>{c.date}</td><td>{c.resource}</td><td>{c.role}</td><td className="crit">{c.load.toFixed(2)}</td><td>{c.capacity}</td><td>{c.items.join('; ')}</td></tr>)}
              </tbody></table>
              {!conflicts.length && <p className="ok">Пересечений нет.</p>}
            </div>
          </>
        )}

        {tab === 'settings' && (
          <div className="card">
            <b>Синхронизация через Облако Mail</b>
            <p className="muted">Данные хранятся локально, в облако уходят только журналы изменений. Пароль сохраняется только на этом устройстве и в облако не передаётся.</p>
            <div className="row">
              <label>Способ:</label>
              <select value={cfg.sync_mode} onChange={(e) => setCfg({ ...cfg, sync_mode: e.target.value })}>
                <option value="off">Выключена</option>
                <option value="webdav">Облако Mail по WebDAV</option>
                <option value="folder">Папка облака на этом компьютере</option>
              </select>
              <label>Имя устройства:</label>
              <input value={cfg.device_name} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} placeholder="HOME-SERVER2" />
            </div>
            {cfg.sync_mode === 'webdav' && (
              <>
                <div className="row">
                  <label>Логин (почта):</label>
                  <input style={{ minWidth: 280 }} value={cfg.sync_user} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} placeholder="name@mail.ru" />
                  <label>Пароль внешнего приложения:</label>
                  <input type="password" style={{ minWidth: 220 }} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён' : 'из настроек Mail ID'} />
                </div>
                <div className="row">
                  <label>Папка в облаке:</label>
                  <input value={cfg.sync_root} onChange={(e) => setCfg({ ...cfg, sync_root: e.target.value })} />
                  <label>Интервал, мин:</label>
                  <input type="number" min="0" style={{ width: 80 }} value={cfg.sync_interval} onChange={(e) => setCfg({ ...cfg, sync_interval: e.target.value })} />
                </div>
                <p className="muted">Пароль: Mail ID → Безопасность → «Пароли для внешних приложений». Обычный пароль почты не подходит; WebDAV зависит от тарифа Облака.</p>
              </>
            )}
            {cfg.sync_mode === 'folder' && (
              <div className="row">
                <label>Папка:</label>
                <input style={{ minWidth: 420 }} value={cfg.sync_folder} onChange={(e) => setCfg({ ...cfg, sync_folder: e.target.value })} placeholder="/home/user/Облако Mail/ProjectManager" />
                <label>Интервал, мин:</label>
                <input type="number" min="0" style={{ width: 80 }} value={cfg.sync_interval} onChange={(e) => setCfg({ ...cfg, sync_interval: e.target.value })} />
              </div>
            )}
            <div className="row">
              <button className="primary" onClick={saveCfg}>Сохранить</button>
              <button onClick={() => run(async () => { await persist(); await call('sync.check'); setMsg('Облако доступно, настройки сохранены'); })}>Проверить подключение</button>
              <button onClick={() => run(async () => { const r = await call('sync.now'); setMsg('Принято ' + r.applied + ', отправлено ' + r.pushed); await reload(); })}>Синхронизировать сейчас</button>
            </div>
            <p className="muted">Последняя синхронизация: {cfg.last_sync || 'ещё не было'} {cfg.sync_status ? '· ' + cfg.sync_status : ''}</p>
            <p className="muted">Устройство: {meta.device}</p>
          </div>
        )}
      </main>
    </>
  );
}
