import React from 'react';
import Gantt from './gantt.jsx';
import { RespEditor } from './modals.jsx';
import { clean, tidy, ru, datesOf, initials, HUE, linkLabel } from './lib.js';

export function PlanTab({ plan, ds, rows, view, meta, stats, overload, noPeople, openTask, openLink, ganttRef }) {
  if (!plan) return <div className="empty"><b>Проект не выбран</b>Нажмите «Обновить», чтобы загрузить базу из облака Mail.</div>;
  return (
    <>
      <div className="kpis">
        <div className="kpi" style={{ '--k': '#2f7dff' }}><u>{noPeople ? 'Финиш без людей' : 'Финиш с людьми'}</u><b>{ru(noPeople ? plan.finish_cpm : plan.finish_leveled)}</b><s>CPM: {ru(plan.finish_cpm)}</s></div>
        <div className="kpi" style={{ '--k': (noPeople && plan.deficit_cpm != null ? plan.deficit_cpm : plan.deficit_days) > 0 ? '#ff4d5e' : '#2fd07a' }}><u>Срок проекта</u><b>{ru(plan.deadline)}</b>
          <s style={{ color: (noPeople && plan.deficit_cpm != null ? plan.deficit_cpm : plan.deficit_days) > 0 ? '#ffb3ba' : '#a9f0cb' }}>{(noPeople && plan.deficit_cpm != null ? plan.deficit_cpm : plan.deficit_days) > 0 ? 'опоздание ' + (noPeople && plan.deficit_cpm != null ? plan.deficit_cpm : plan.deficit_days) + ' дн.' : 'в срок'}</s></div>
        <div className="kpi" style={{ '--k': '#22d3ee' }}><u>Готовность</u><b>{stats.avg}%</b><s>{stats.done} из {stats.total} завершено</s>
          <div className="prog" style={{ marginTop: 8 }}><i style={{ width: stats.avg + '%' }} /></div></div>
        <div className="kpi" style={{ '--k': '#f7b32b' }}><u>Критический путь</u><b>{stats.crit}</b><s>задач без резерва</s></div>
        <div className="kpi" style={{ '--k': noPeople ? '#7f93ad' : '#a78bfa' }}><u>Перегрузки людей</u><b>{noPeople ? '—' : overload.length}</b><s>{noPeople ? 'учёт людей выключен' : stats.conflicts + ' дней с перегрузкой'}</s></div>
      </div>
      <div className="card">
        <h3>Диаграмма Ганта · {view.mode === 'plan' ? 'плановые даты' : view.mode === 'cpm' ? 'расчёт без людей (CPM)' : 'с учётом людей'}
          <span className="sp"><button className="btn sm" onClick={() => openTask()}>＋ Задача</button><button className="btn sm" onClick={() => openLink()}>＋ Зависимость</button></span></h3>
        <div className="legend">
          {Object.entries(meta.stages || {}).map(([k, v]) => <span key={k}><i style={{ background: HUE[k] || '#2f7dff' }} />{v}</span>)}
          <span><i style={{ background: '#ff4d5e' }} />критический путь</span><span><i style={{ background: '#22d3ee' }} />сегодня</span><span><i style={{ background: '#7f93ad' }} />плановые сроки</span>
        </div>
        <Gantt plan={plan} rows={rows} view={view} innerRef={ganttRef} />
      </div>
      <div className="grid2">
        <div className="card"><h3>Сценарии «успеть в срок»</h3>
          <table><thead><tr><th>Сценарий</th><th>Финиш</th><th>Выигрыш</th><th>Итог</th></tr></thead><tbody>
            {(plan.scenarios || []).map((x) => <tr key={x.key}><td>{tidy(x.title)}</td><td>{ru(x.finish_date)}</td><td>−{x.gain_days} дн.</td>
              <td><span className={'tag ' + (x.meets_deadline ? 'done' : 'crit')}>{x.meets_deadline ? 'в срок' : 'не успеть'}</span></td></tr>)}
          </tbody></table></div>
        <div className="card"><h3>Рекомендации</h3>
          <ul className="list">{(plan.suggestions || []).map((x, i) => <li key={i}>{tidy(x)}</li>)}</ul>
          <p className="muted">Источник: {ds ? ds.source : '—'}</p>
          {plan.explain && <p className="muted">{plan.explain}</p>}</div>
      </div>
    </>
  );
}

export function WorksTab({ ds, rows, bulk, setBulk, bulkDone, showEverything, openTask, sel, pick, parentOf, view }) {
  if (!ds) return null;
  const flat = rows.filter((r) => !r.node.group);
  return (
    <>
      {bulk.size > 0 && <div className="bulk">Выбрано: {bulk.size}
        <button className="btn sm cyan" onClick={bulkDone}>Отметить выполненными</button>
        <button className="btn sm" onClick={() => setBulk(new Set())}>Снять выделение</button></div>}
      <div className="card"><h3>Задачи проекта<span className="sp"><button className="btn sm" onClick={showEverything}>Показать все</button><button className="btn sm green" onClick={() => openTask()}>＋ Задача</button></span></h3>
        <div style={{ maxHeight: '58vh', overflow: 'auto' }}>
          <table><thead><tr>
            <th style={{ width: 30 }}><input type="checkbox" checked={bulk.size > 0 && bulk.size === flat.length} onChange={(e) => setBulk(e.target.checked ? new Set(flat.map((r) => r.node.id)) : new Set())} /></th>
            <th>Задача</th><th>Входит в</th><th>План</th><th>Расчёт</th><th>Дни</th><th>Готовность</th><th>Ответственный</th><th>Резерв</th>
          </tr></thead><tbody>
            {flat.map(({ node: t }) => {
              const p = parentOf(t); const d = datesOf(t, view.mode);
              return (
                <tr key={t.id} className={sel === t.id ? 'on' : ''} onClick={() => pick(t.id)} style={{ cursor: 'pointer' }}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={bulk.has(t.id)} onChange={(e) => { const c = new Set(bulk); e.target.checked ? c.add(t.id) : c.delete(t.id); setBulk(c); }} /></td>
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
  );
}

export function LinksTab({ allLinks, openLink, delLink }) {
  return (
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
  );
}

export function PeopleTab(p) {
  const { resps, respQuery, setRespQuery, respForm, setRespForm, saveResp, delResp, importResp, loadResps, respErr, setRespErr,
    overload, allDays, setAllDays, dayRows, cfg, busy, openRespModal } = p;
  const shown = resps.filter((r) => !respQuery || [r.name, r.position, r.email, r.phone].some((v) => String(v || '').toLowerCase().includes(respQuery.toLowerCase())));
  return (
    <>
      <div className="ribbon info">Справочник читается из таблицы <b style={{ margin: '0 4px' }}>responsibles</b> общей базы «{cfg.basa_dir}».
        <span className="sp"><button className="btn sm" onClick={loadResps}>Обновить</button><button className="btn sm cyan" onClick={importResp}>Импорт из задач</button>
          <button className="btn sm green" onClick={openRespModal}>＋ Ответственный</button></span></div>
      {respErr && <div className="ribbon err">Справочник: {respErr}<button className="x" onClick={() => setRespErr('')}>×</button></div>}
      <div className="grid2">
        <div className="card">
          <h3>Справочник ответственных · {resps.length}<span className="sp"><input className="mini" style={{ minWidth: 150 }} placeholder="Поиск по ФИО…" value={respQuery} onChange={(e) => setRespQuery(e.target.value)} /></span></h3>
          <RespEditor form={respForm} setForm={setRespForm} onSave={saveResp} onImport={importResp} busy={busy} />
          <div style={{ maxHeight: '42vh', overflow: 'auto', marginTop: 12 }}>
            <table><thead><tr><th>ФИО</th><th>Должность</th><th>Контакты</th><th>Задач</th><th></th></tr></thead><tbody>
              {shown.map((r) => (
                <tr key={r.id} className={respForm.id === r.id ? 'on' : ''}>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="avatar" style={{ width: 26, height: 26, flex: '0 0 26px', fontSize: 10 }}>{initials(r.name)}</span><span style={{ color: '#e9f0fa' }}>{r.name}</span></div></td>
                  <td>{r.position || '—'}</td><td className="muted">{[r.email, r.phone].filter(Boolean).join(' · ') || '—'}</td>
                  <td><span className={'tag ' + (r.tasks ? 'done' : '')}>{r.tasks}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn sm" onClick={() => setRespForm({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '' })}>Изменить</button>{' '}
                    <button className="btn sm danger" onClick={() => delResp(r)}>Удалить</button></td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan="5" className="muted">{resps.length ? 'Ничего не найдено.' : 'Справочник пуст — нажмите «Импорт из задач».'}</td></tr>}
            </tbody></table>
          </div>
        </div>
        <div className="card"><h3>Перегрузки по людям<span className="sp"><button className="btn sm" onClick={() => setAllDays(!allDays)}>{allDays ? 'Свернуть дни' : 'По дням'}</button></span></h3>
          {overload.length ? (
            <>
              {overload.map((o) => (
                <div className="person" key={o.name}>
                  <span className="avatar">{initials(o.name)}</span>
                  <div className="grow"><div className="nm2">{o.name}</div>
                    <div className="muted">{ru(o.first)} → {ru(o.last)} · пик {Number(o.max).toFixed(2)} при ёмкости {o.capacity}</div>
                    <div className="load" style={{ marginTop: 5 }}><i style={{ width: Math.min(100, (o.max / Math.max(1, o.capacity)) * 50) + '%' }} /></div></div>
                  <span className="tag crit">{o.days} дн.</span>
                </div>
              ))}
              {allDays && <div style={{ maxHeight: '34vh', overflow: 'auto', marginTop: 10 }}>
                <table><thead><tr><th>Дата</th><th>Кто</th><th>Загрузка</th><th>Задачи</th></tr></thead><tbody>
                  {dayRows.map((c, i) => <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{ru(c.date)}</td><td>{tidy(c.name)}</td>
                    <td><span className="tag crit">{Number(c.units || 0).toFixed(2)} / {c.capacity}</span></td>
                    <td className="muted">{tidy(Array.isArray(c.tasks) ? c.tasks.map(clean).join('; ') : c.tasks)}</td></tr>)}
                </tbody></table></div>}
            </>
          ) : <div className="empty"><b>Перегрузок нет</b>Загрузка исполнителей укладывается в ёмкость по всему проекту.</div>}
        </div>
      </div>
    </>
  );
}

export function FieldsTab({ fields, nf, setNf, addField, hideField, loadFields }) {
  return (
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
  );
}

export function SettingsTab({ cfg, setCfg, secret, setSecret, save, connect, refresh, sync, projects, busy }) {
  const linked = !!(cfg.sync_user && cfg.has_secret);
  const [test, setTest] = React.useState(null);
  const runTest = async () => {
    setTest({ state: 'wait', text: 'Проверяем доступ к облаку…' });
    try { const r = await window.pm.invoke('basa.refresh'); setTest({ state: 'ok', text: 'Облако доступно, проектов: ' + r.projects.length + ' · размер базы ' + Math.round((r.size || 0) / 1024) + ' КБ' }); }
    catch (e) { setTest({ state: 'err', text: e.message }); }
  };
  return (
    <>
      <div className="ribbon info">
        <b style={{ marginRight: 6 }}>Облако Mail</b>
        {linked ? 'учётные данные сохранены на этом устройстве' : 'подключение не заполнено — база не загрузится'}
        <span className="sp">
          <span className={'tag ' + (linked ? 'done' : 'crit')}>{linked ? 'ключ сохранён' : 'нет пароля'}</span>
          <span className="tag fs">папка: {cfg.basa_dir || 'BasaProject'}</span>
          <span className="tag">{(projects || []).length} проектов</span>
        </span>
      </div>
      <div className="grid2">
        <div className="card">
          <h3>Подключение к Облаку Mail<span className="sp"><button className="btn sm" onClick={runTest} disabled={busy || !linked}>Проверить связь</button></span></h3>
          <div className="fld"><label>Логин (почта Mail)</label>
            <input className="inp" value={cfg.sync_user || ''} onChange={(e) => setCfg({ ...cfg, sync_user: e.target.value })} placeholder="name@mail.ru" autoComplete="off" /></div>
          <div className="fld"><label>Пароль внешнего приложения</label>
            <input className="inp" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={cfg.has_secret ? 'сохранён — введите новый, чтобы заменить' : 'из Mail ID → Безопасность'} autoComplete="new-password" /></div>
          <div className="two">
            <div className="fld"><label>Папка базы в облаке</label><input className="inp" value={cfg.basa_dir || ''} onChange={(e) => setCfg({ ...cfg, basa_dir: e.target.value })} placeholder="BasaProject" /></div>
            <div className="fld"><label>Имя устройства</label><input className="inp" value={cfg.device_name || ''} onChange={(e) => setCfg({ ...cfg, device_name: e.target.value })} placeholder="HOME-PC" /></div>
          </div>
          <div className="two">
            <div className="fld"><label>Режим синхронизации</label>
              <select className="inp" value={cfg.sync_mode || 'off'} onChange={(e) => setCfg({ ...cfg, sync_mode: e.target.value })}>
                <option value="off">вручную кнопкой</option><option value="webdav">авто по интервалу</option></select></div>
            <div className="fld"><label>Интервал, мин</label><input className="inp" type="number" min="0" value={cfg.sync_interval || '15'} onChange={(e) => setCfg({ ...cfg, sync_interval: e.target.value })} /></div>
          </div>
          <div className="drow">
            <button className="btn primary" onClick={connect} disabled={busy}>Сохранить и подключить</button>
            <button className="btn" onClick={save} disabled={busy}>Только сохранить</button>
            <button className="btn cyan" onClick={refresh} disabled={busy || !linked}>Загрузить базу</button>
            <button className="btn green" onClick={sync} disabled={busy || !linked}>Синхронизировать</button>
          </div>
          {test && <div className={'ribbon ' + (test.state === 'ok' ? 'ok' : test.state === 'err' ? 'err' : 'info')} style={{ marginTop: 12 }}>{test.text}<button className="x" onClick={() => setTest(null)}>×</button></div>}
          <p className="muted" style={{ marginTop: 10 }}>Пароль хранится только на этом компьютере в системном хранилище и в облако не передаётся. Обычный пароль почты не подходит — нужен пароль внешнего приложения.</p>
        </div>
        <div className="card">
          <h3>Как подключить и как считается план</h3>
          <ul className="list">
            <li>Mail ID → Безопасность → «Пароли для внешних приложений» → создать пароль, вставить сюда.</li>
            <li>Папка базы должна совпадать с папкой в программе «Управление проектами» (обычно <b>BasaProject</b>).</li>
            <li>Для безопасных проб используйте отдельную папку, например <b>BasaProjectTest</b>.</li>
            <li><b>Расчётное начало</b> = максимум из планового начала и ограничений предшественников.</li>
            <li><b>FS</b>: финиш предшественника + лаг + 1 рабочий день. <b>SS</b>: его старт + лаг. <b>FF/SF</b>: финиш/старт + лаг − длительность.</li>
            <li><b>Ползунок «Люди»</b>: 100% — полное выравнивание по исполнителям, 0% — люди не учитываются вовсе.</li>
            <li>Задачи, связи, ответственные и поля пишутся в общую базу — «Управление проектами» видит те же данные.</li>
          </ul>
        </div>
      </div>
    </>
  );
}