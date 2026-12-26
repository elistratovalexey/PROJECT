import React, { useEffect, useState } from 'react';
const call = (m, a) => window.pm.invoke(m, a);
const D = 86400000;
const t0 = (s) => new Date(s + 'T00:00:00Z').getTime();

function Gantt({ plan }) {
  if (!plan || !plan.tasks || !plan.tasks.length) return <div className="card">В проекте нет работ (plan_fact пуст)</div>;
  const ts = plan.tasks;
  const min = Math.min(...ts.map((t) => t0(t.level_start)));
  const max = Math.max(...ts.map((t) => t0(t.level_end)), t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const W = Math.max(760, days * 13), RH = 24, L = 260, H = ts.length * RH + 30;
  const x = (s) => L + ((t0(s) - min) / D) * ((W - L) / days);
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <b>Диаграмма Ганта</b> — красный: критический путь, пунктир: срок проекта
      <svg width={W} height={H}>
        <line x1={x(plan.deadline)} y1={0} x2={x(plan.deadline)} y2={H} stroke="#b91c1c" strokeDasharray="5 4" />
        {ts.map((t, i) => {
          const y = i * RH + 16, a = x(t.level_start), b = x(t.level_end) + (W - L) / days;
          return (
            <g key={t.id}>
              <text x={4} y={y + 14} fontSize="12">{t.name.slice(0, 34)}</text>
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
  const [tab, setTab] = useState('plan');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ basa_dir: 'BasaProject', sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_folder: '', sync_interval: '15', device_name: '' });
  const [secret, setSecret] = useState('');
  const [upd, setUpd] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const persist = async () => {
    const payload = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_folder: cfg.sync_folder, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await call('settings.set', payload);
    setCfg(await call('settings.get'));
  };
  const refresh = () => run(async () => {
    await persist();
    const r = await call('basa.refresh');
    setProjects(r.projects);
    setMsg('База загружена: проектов ' + r.projects.length + ' (' + Math.round(r.size / 1024) + ' КБ)');
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); setData(await call('basa.project', { id })); }
  });
  const open = (id) => run(async () => { setPid(id); setData(await call('basa.project', { id })); });

  useEffect(() => { run(async () => { setMeta(await call('meta')); setCfg(await call('settings.get')); }); }, []);
  useEffect(() => { if (projects.length && !data) open(pid || projects[0].id); }, [projects]);

  const plan = data && data.plan, ds = data && data.dataset;
  const checkUpdate = () => run(async () => { setUpd(await call('update.check')); });
  const installUpdate = () => run(async () => { const r = await call('update.install', upd); setMsg(r.message); });

  return (
    <>
      <header>
        <b>Project Manager v{meta.version}</b>
        <select value={pid} onChange={(e) => open(e.target.value)} style={{ minWidth: 260 }}>
          {!projects.length && <option value="">— проекты не загружены —</option>}
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="primary" onClick={refresh} disabled={busy}>Обновить из облака</button>
        <button onClick={checkUpdate} disabled={busy}>Обновление через GitHub</button>
        {[['plan', 'План и сроки'], ['works', 'Работы'], ['people', 'Люди'], ['settings', 'Настройки']].map(([k, t]) => (
          <button key={k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>{t}</button>
        ))}
      </header>
      <main>
        {err && <div className="card err">Ошибка: {err}</div>}
        {msg && <div className="card ok">{msg}</div>}
        {upd && (
          <div className="card">
            <b>Обновление через GitHub</b>
            <p>Установлено: {upd.current} · В релизе: {upd.version} {upd.has_update ? <span className="crit">— доступно обновление</span> : <span className="ok">— версия актуальна</span>}</p>
            {upd.notes && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{upd.notes}</pre>}
            <div className="row">
              {upd.has_update && <button className="primary" onClick={installUpdate}>Скачать и запустить установщик</button>}
              <button onClick={() => setUpd(null)}>Скрыть</button>
            </div>
          </div>
        )}

        {tab === 'plan' && plan && (
          <>
            <div className="card">
              <b>{plan.project.name}</b> <span className="muted">источник: {ds.source}</span><br />
              Старт: {plan.start_date} · Финиш (CPM): {plan.finish_cpm} · с учётом людей: <b>{plan.finish_leveled}</b> · срок: {plan.deadline} ·{' '}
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

        {tab === 'works' && ds && (
          <div className="card"><b>Работы проекта (plan_fact)</b>
            <table><thead><tr><th>Работа</th><th>Вид</th><th>Подпроект</th><th>Начало</th><th>Окончание</th><th>Дн.</th><th>%</th><th>Ответственный</th><th>Статус</th></tr></thead><tbody>
              {ds.tasks.map((t) => <tr key={t.id}><td>{t.name}</td><td>{t.work_type}</td><td>{t.subproject}</td><td>{t.start_plan || ''}</td><td>{t.end_plan || ''}</td><td>{t.duration_days}</td><td>{t.progress}</td><td>{t.responsible}</td><td>{t.status}</td></tr>)}
            </tbody></table>
            <p className="muted">Связей: {ds.deps.length}. Данные читаются из базы, изменения вносятся в программе «База».</p>
          </div>
        )}

        {tab === 'people' && ds && (
          <>
            <div className="card"><b>Ответственные</b>
              <table><thead><tr><th>Имя</th><th>Специализация</th><th>Должность</th></tr></thead><tbody>
                {ds.resources.map((r) => <tr key={r.id}><td>{r.name}</td><td>{meta.roles[r.role]}</td><td>{r.department}</td></tr>)}
              </tbody></table>
            </div>
            <div className="card"><b>Пересечения по людям</b>
              <table><thead><tr><th>Дата</th><th>Кто</th><th>Загрузка</th><th>Ёмкость</th><th>Работы</th></tr></thead><tbody>
                {(plan ? plan.conflicts : []).map((c, i) => <tr key={i}><td>{c.date}</td><td>{c.name}</td><td className="crit">{c.units.toFixed(2)}</td><td>{c.capacity}</td><td>{c.tasks.join('; ')}</td></tr>)}
              </tbody></table>
              {plan && !plan.conflicts.length && <p className="ok">Пересечений нет.</p>}
            </div>
          </>
        )}

        {tab === 'settings' && (
          <div className="card">
            <b>Облако Mail</b>
            <div className="row">
              <label>Логин (почта):</label>
              <input style={{ minWidth: 260 }} value={cfg.sync_user} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} placeholder="name@mail.ru" />
              <label>Пароль внешнего приложения:</label>
              <input type="password" style={{ minWidth: 200 }} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён' : 'из Mail ID'} />
            </div>
            <div className="row">
              <label>Папка базы проектов:</label>
              <input value={cfg.basa_dir} onChange={(e) => setCfg({ ...cfg, basa_dir: e.target.value })} />
              <label>Папка наших данных:</label>
              <input value={cfg.sync_root} onChange={(e) => setCfg({ ...cfg, sync_root: e.target.value })} />
              <label>Имя устройства:</label>
              <input value={cfg.device_name} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} />
            </div>
            <div className="row">
              <button className="primary" onClick={() => run(async () => { await persist(); setSecret(''); setMsg('Настройки сохранены'); })}>Сохранить</button>
              <button onClick={refresh}>Загрузить базу проектов</button>
            </div>
            <p className="muted">База читается из {'{папка}'}/projects.db.gz (программа «База»). Пароль хранится только на этом устройстве.</p>
          </div>
        )}
      </main>
    </>
  );
}
