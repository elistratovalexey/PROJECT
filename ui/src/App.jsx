import React, { useEffect, useMemo, useState } from 'react';
import * as tree from './tree.js';
const call = (m, a) => window.pm.invoke(m, a);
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
  const [syncInfo, setSyncInfo] = useState(null);
  const [fields, setFields] = useState([]);
  const [nf, setNf] = useState({ key: '', label: '', type: 'text', options: '', width: 120 });
  const [edit, setEdit] = useState(null);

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
  const ru = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : (iso || ''); };
  const doSync = () => run(async () => {
    const r = await call('basa.sync'); setSyncInfo(r);
    setMsg('Синхронизация: принято из облака ' + r.ops + ', конфликтов ' + r.conflicts + (r.pushed ? '; ваши правки выгружены' : '; выгружать нечего'));
    const l = await call('basa.refresh'); setProjects(l.projects);
    const id = pid || (l.projects[0] && l.projects[0].id);
    if (id) { setPid(id); setData(await call('basa.project', { id })); }
  });
  const loadFields = () => run(async () => setFields(await call('basa.fields')));
  const addField = () => run(async () => { await call('basa.field.add', nf); setNf({ key: '', label: '', type: 'text', options: '', width: 120 }); await loadFields(); if (pid) setData(await call('basa.project', { id: pid })); });
  const hideField = (id) => run(async () => { await call('basa.field.hide', { id }); await loadFields(); });
  const saveWork = () => run(async () => { await call('basa.update', { project: pid, number: edit.number, patch: edit.patch }); setData(await call('basa.project', { id: pid })); setEdit(null); setMsg('Работа сохранена локально. Нажмите «Синхронизировать».'); });
  const delWork = () => run(async () => { await call('basa.delete', { project: pid, number: selNode.number }); setData(await call('basa.project', { id: pid })); setSel(null); });
  const open = (id) => run(async () => { setPid(id); setSel(null); setCollapsed(new Set()); setData(await call('basa.project', { id })); });

  useEffect(() => { run(async () => {
    setMeta(await call('meta'));
    const st = await call('settings.get'); setCfg(st);
    if (!st.sync_user || !st.has_secret) { setMsg('Заполните логин и пароль облака в «Настройках», затем «Обновить из облака».'); return; }
    try { await call('basa.sync'); } catch (e) { setErr('Автосинхронизация: ' + e.message); }
    const l = await call('basa.refresh'); setProjects(l.projects);
    if (l.projects.length) { const id = l.projects[0].id; setPid(id); setData(await call('basa.project', { id })); }
  }); }, []);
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
        <button onClick={doSync} disabled={busy}>Синхронизировать</button>
        <button onClick={() => run(async () => setUpd(await call('update.check')))}>Обновление через GitHub</button>
        {[['plan', 'План и сроки'], ['works', 'Работы'], ['people', 'Люди'], ['fields', 'Поля'], ['settings', 'Настройки']].map(([k, t]) => (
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
                <div className="row">
                  <button onClick={() => setEdit({ number: selNode.number, patch: { name: selNode.raw_name || selNode.name, responsible: selNode.responsible || '', status: selNode.status || '', progress: selNode.progress || 0, start_plan: ru(selNode.start_plan), duration_qty: selNode.duration_days || 1, duration_unit: 'Рабочие дни' } })}>Изменить</button>
                  <button onClick={delWork}>Удалить работу</button>
                  <button onClick={() => setSel(null)}>Закрыть карточку</button>
                </div>
                {edit && edit.number === selNode.number && (
                  <div className="row">
                    <input value={edit.patch.name} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, name: e.target.value } })} placeholder="Наименование" style={{ minWidth: 220 }} />
                    <input value={edit.patch.responsible} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, responsible: e.target.value } })} placeholder="Ответственный" />
                    <input value={edit.patch.status} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, status: e.target.value } })} placeholder="Статус" />
                    <input type="number" min="0" max="100" value={edit.patch.progress} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, progress: Number(e.target.value) } })} style={{ width: 70 }} />
                    <input value={edit.patch.start_plan} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, start_plan: e.target.value } })} placeholder="ДД.ММ.ГГГГ" style={{ width: 110 }} />
                    <input type="number" min="0" value={edit.patch.duration_qty} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_qty: Number(e.target.value) } })} style={{ width: 70 }} />
                    <select value={edit.patch.duration_unit} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, duration_unit: e.target.value } })}>
                      <option>Календарные дни</option><option>Рабочие дни</option><option>Недели</option>
                    </select>
                    <button className="primary" onClick={saveWork}>Сохранить</button>
                    <button onClick={() => setEdit(null)}>Отмена</button>
                  </div>
                )}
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

            {tab === 'fields' && (
              <div className="card">
                <b>Пользовательские поля</b>
                <div className="row"><button onClick={loadFields}>Показать поля</button></div>
                <table><thead><tr><th>Ключ</th><th>Название</th><th>Тип</th><th>Видимо</th><th></th></tr></thead><tbody>
                  {fields.map((f) => (
                    <tr key={f.id}><td>{f.key}</td><td>{f.label}</td><td>{f.type}</td><td>{f.visible ? 'да' : 'нет'}</td>
                      <td>{f.visible ? <button onClick={() => hideField(f.id)}>Скрыть</button> : null}</td></tr>
                  ))}
                </tbody></table>
                <div className="row" style={{ marginTop: 8 }}>
                  <input placeholder="ключ (латиница)" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} />
                  <input placeholder="Название по-русски" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} style={{ minWidth: 200 }} />
                  <select value={nf.type} onChange={(e) => setNf({ ...nf, type: e.target.value })}>
                    <option value="text">текст</option><option value="int">целое</option><option value="float">число</option>
                    <option value="date">дата</option><option value="bool">да/нет</option><option value="list">список</option>
                  </select>
                  {nf.type === 'list' && <input placeholder='["Вариант 1","Вариант 2"]' value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} style={{ minWidth: 200 }} />}
                  <input type="number" value={nf.width} onChange={(e) => setNf({ ...nf, width: Number(e.target.value) })} style={{ width: 80 }} />
                  <button className="primary" onClick={addField}>Создать поле</button>
                </div>
                <p className="muted">Поле создаётся в локальной базе и в реестре pm_fields. После «Синхронизировать» оно появится в «Управлении проектами» (колонка создаётся при его запуске).</p>
                {syncInfo && <p className="muted">Последняя синхронизация: операций {syncInfo.ops}, конфликтов {syncInfo.conflicts}, новых колонок {syncInfo.added.length}, попытка {syncInfo.attempt}</p>}
              </div>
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
