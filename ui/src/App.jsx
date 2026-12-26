import React, { useEffect, useMemo, useState } from 'react';
const call = (m, a) => window.pm.invoke(m, a);
const tree = require('../../core/tree.js');
const D = 86400000;
const t0 = (s) => new Date(s + 'T00:00:00Z').getTime();

function Gantt({ plan, rows }) {
  const ts = rows.filter((r) => r.node.level_start && r.node.level_end);
  if (!plan || !ts.length) return <div className="card">Нет работ с датами</div>;
  const min = Math.min(...ts.map((r) => t0(r.node.level_start)));
  const max = Math.max(...ts.map((r) => t0(r.node.level_end)), t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const W = Math.max(720, days * 13), RH = 24, L = 250, H = ts.length * RH + 30;
  const x = (s) => L + ((t0(s) - min) / D) * ((W - L) / days);
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <b>Диаграмма Ганта</b> — порядок строк совпадает с деревом слева
      <svg width={W} height={H}>
        <line x1={x(plan.deadline)} y1={0} x2={x(plan.deadline)} y2={H} stroke="#b91c1c" strokeDasharray="5 4" />
        {ts.map((r, i) => {
          const t = r.node, y = i * RH + 16, a = x(t.level_start), b = x(t.level_end) + (W - L) / days;
          return (
            <g key={t.id}>
              <text x={4 + r.depth * 10} y={y + 14} fontSize="12">{t.name.slice(0, 30)}</text>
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
  const [cfg, setCfg] = useState({ basa_dir: 'BasaProject', sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_interval: '15', device_name: '' });
  const [secret, setSecret] = useState('');
  const [upd, setUpd] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const [sel, setSel] = useState(null);
  const [query, setQuery] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const persist = async () => {
    const payload = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await call('settings.set', payload);
    setCfg(await call('settings.get'));
  };
  const refresh = () => run(async () => {
    await persist();
    const r = await call('basa.refresh');
    setProjects(r.projects);
    setMsg('Проектов загружено: ' + r.projects.length);
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); setData(await call('basa.project', { id })); }
  });
  const open = (id) => run(async () => { setPid(id); setSel(null); setCollapsed(new Set()); setData(await call('basa.project', { id })); });

  useEffect(() => { run(async () => { setMeta(await call('meta')); setCfg(await call('settings.get')); }); }, []);
  useEffect(() => { if (projects.length && !data) open(pid || projects[0].id); }, [projects]);

  const plan = data && data.plan, ds = data && data.dataset;
  const rows = useMemo(() => {
    if (!ds) return [];
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    const merged = ds.tasks.map((t) => Object.assign({}, t, byId.get(t.id) || {}));
    return tree.flatten(tree.build(merged), collapsed, query);
  }, [ds, plan, collapsed, query]);
  const selNode = rows.map((r) => r.node).find((n) => n.id === sel) || (ds ? ds.tasks.find((t) => t.id === sel) : null);
  const toggle = (id) => { const c = new Set(collapsed); if (c.has(id)) c.delete(id); else c.add(id); setCollapsed(c); };

  return (
    <>
      <header>
        <b>Project Manager v{meta.version}</b>
        <select value={pid} onChange={(e) => open(e.target.value)} style={{ minWidth: 240 }}>
          {!projects.length && <option value="">— проекты не загружены —</option>}
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="primary" onClick={refresh} disabled={busy}>Обновить из облака</button>
        <button onClick={() => run(async () => setUpd(await call('update.check')))}>Обновление через GitHub</button>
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
            <p>Установлено {upd.current} · в релизе {upd.version} {upd.has_update ? <span className="crit">— есть обновление</span> : <span className="ok">— актуально</span>}</p>
            <div className="row">
              {upd.has_update && <button className="primary" onClick={() => run(async () => { const r = await call('update.install', upd); setMsg(r.message); })}>Скачать и запустить установщик</button>}
              <button onClick={() => setUpd(null)}>Скрыть</button>
            </div>
          </div>
        )}

        <div className="layout">
          <aside className="sidebar">
            <b>Дерево работ</b>
            <div className="row" style={{ marginTop: 6 }}>
              <input placeholder="Поиск работы…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1, minWidth: 100 }} />
            </div>
            <div className="row">
              <button onClick={() => setCollapsed(new Set())}>Развернуть всё</button>
              <button onClick={() => setCollapsed(new Set((ds ? ds.tasks : []).map((t) => t.id).concat(rows.map((r) => r.node.id))))}>Свернуть всё</button>
            </div>
            {!ds && <p className="muted">Загрузите базу и выберите проект.</p>}
            {rows.map(({ node, depth, kids, open }) => (
              <div key={node.id} className={'trow' + (sel === node.id ? ' sel' : '')} style={{ paddingLeft: depth * 14 }} onClick={() => setSel(node.id)}>
                {kids
                  ? <button className="tog" onClick={(e) => { e.stopPropagation(); toggle(node.id); }}>{open ? '−' : '+'}</button>
                  : <span className="tog" style={{ border: 'none', background: 'transparent' }}>·</span>}
                <span className="dot" style={{ background: node.critical ? '#dc2626' : (node.progress >= 100 ? '#16a34a' : '#2563eb') }} />
                <span className="tname" title={node.name}>{node.name}</span>
                <span className="badge">{node.agg && node.agg.kids ? node.agg.progress + '%' : (node.progress || 0) + '%'}</span>
              </div>
            ))}
            {ds && <p className="muted">Всего работ: {ds.tasks.length} · связей: {ds.deps.length}</p>}
          </aside>

          <section className="content">
            {selNode && (
              <div className="card">
                <b>{selNode.name}</b> <span className="muted">{selNode.work_type || selNode.stage_ru || ''}</span>
                <div className="row">
                  <span>План: {selNode.start_plan || '—'} → {selNode.end_plan || '—'}</span>
                  <span>Расчёт: {selNode.level_start || '—'} → {selNode.level_end || '—'}</span>
                  <span>Факт: {selNode.start_fact || '—'} → {selNode.end_fact || '—'}</span>
                </div>
                <div className="row">
                  <span>Длительность: {selNode.duration_days || '—'} дн.</span>
                  <span>Готовность: {selNode.progress || 0}%</span>
                  <span>Ответственный: {selNode.responsible || '—'}</span>
                  <span>Подпроект: {selNode.subproject || '—'}</span>
                  <span>Статус: {selNode.status || '—'}</span>
                  {selNode.slack !== undefined && <span className={selNode.critical ? 'crit' : 'ok'}>Резерв: {selNode.slack} дн.</span>}
                </div>
                {selNode.agg && selNode.agg.kids > 0 && <p className="muted">В ветке работ: {selNode.agg.count - 1}, средняя готовность {selNode.agg.progress}%</p>}
                <button onClick={() => setSel(null)}>Закрыть карточку</button>
              </div>
            )}

            {tab === 'plan' && plan && (
              <>
                <div className="card">
                  <b>{plan.project.name}</b><br />
                  Старт {plan.start_date} · финиш (CPM) {plan.finish_cpm} · с учётом людей <b>{plan.finish_leveled}</b> · срок {plan.deadline} ·{' '}
                  {plan.deficit_days > 0 ? <span className="crit">опоздание {plan.deficit_days} дн.</span> : <span className="ok">в срок</span>}
                </div>
                <Gantt plan={plan} rows={rows} />
                <div className="card"><b>Сценарии «успеть в срок»</b>
                  <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш</th><th>В срок?</th></tr></thead><tbody>
                    {plan.scenarios.map((s) => <tr key={s.key}><td>{s.title}</td><td>{s.finish_date}</td><td>{s.gain_days} дн.</td><td className={s.meets_deadline ? 'ok' : 'crit'}>{s.meets_deadline ? 'да' : 'нет'}</td></tr>)}
                  </tbody></table>
                </div>
                <div className="card"><b>Рекомендации</b><ul>{plan.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
              </>
            )}

            {tab === 'works' && ds && (
              <div className="card"><b>Работы в порядке дерева</b>
                <table><thead><tr><th>Работа</th><th>Вид</th><th>Начало</th><th>Окончание</th><th>Дн.</th><th>%</th><th>Ответственный</th><th>Резерв</th></tr></thead><tbody>
                  {rows.map(({ node, depth }) => (
                    <tr key={node.id} onClick={() => setSel(node.id)} style={{ cursor: 'pointer' }}>
                      <td style={{ paddingLeft: 6 + depth * 14 }}>{node.name}</td>
                      <td>{node.work_type || ''}</td><td>{node.start_plan || ''}</td><td>{node.end_plan || ''}</td>
                      <td>{node.duration_days || ''}</td><td>{node.progress || 0}</td><td>{node.responsible || ''}</td>
                      <td className={node.critical ? 'crit' : ''}>{node.slack === undefined ? '' : node.slack}</td>
                    </tr>
                  ))}
                </tbody></table>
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
                  <label>Логин:</label>
                  <input style={{ minWidth: 240 }} value={cfg.sync_user} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} />
                  <label>Пароль внешнего приложения:</label>
                  <input type="password" style={{ minWidth: 180 }} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён' : 'из Mail ID'} />
                </div>
                <div className="row">
                  <label>Папка базы:</label>
                  <input value={cfg.basa_dir} onChange={(e) => setCfg({ ...cfg, basa_dir: e.target.value })} />
                  <label>Имя устройства:</label>
                  <input value={cfg.device_name} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} />
                </div>
                <div className="row">
                  <button className="primary" onClick={() => run(async () => { await persist(); setSecret(''); setMsg('Настройки сохранены'); })}>Сохранить</button>
                  <button onClick={refresh}>Загрузить базу проектов</button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
