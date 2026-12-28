import React from 'react';
import { RespCombo } from './bits.jsx';
import { clean, LINKS, UNITS, initials } from './lib.js';

export function RespEditor({ form, setForm, onSave, onImport, busy }) {
  return (
    <>
      <div className="two">
        <div className="fld"><label>ФИО</label><input className="inp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Коваль В.К." /></div>
        <div className="fld"><label>Должность</label><input className="inp" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} placeholder="Конструктор" /></div>
        <div className="fld"><label>E-mail</label><input className="inp" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@mail.ru" /></div>
        <div className="fld"><label>Телефон</label><input className="inp" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+7 ..." /></div>
      </div>
      <div className="drow">
        <button className="btn primary" onClick={onSave} disabled={busy}>{form.id ? 'Сохранить изменения' : 'Добавить в справочник'}</button>
        {form.id && <button className="btn" onClick={() => setForm({ id: null, name: '', position: '', email: '', phone: '' })}>Новая запись</button>}
        <button className="btn" onClick={onImport} disabled={busy}>Импорт из задач</button>
      </div>
    </>
  );
}

export function TaskModal({ form, setForm, merged, uniq, respNames, onRespModal, onCancel, onCreate, busy }) {
  if (!form) return null;
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal">
        <h2>Новая задача</h2>
        <div className="sub">Номер присвоится автоматически. Задача сразу попадёт в дерево и на диаграмму.</div>
        <div className="fld"><label>Наименование</label><input className="inp" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Изготовление корпуса" /></div>
        <div className="two">
          <div className="fld"><label>Входит в задачу</label>
            <select className="inp" value={form.parent} onChange={(e) => setForm({ ...form, parent: e.target.value })}>
              <option value="">— корневая —</option>
              {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
            </select></div>
          <div className="fld"><label>Ответственный</label><RespCombo value={form.responsible} names={respNames} onAdd={onRespModal} onChange={(v) => setForm({ ...form, responsible: v })} /></div>
          <div className="fld"><label>Вид работ</label>
            <input className="inp" list="wt" value={form.work_type} onChange={(e) => setForm({ ...form, work_type: e.target.value })} placeholder="Изготовление" />
            <datalist id="wt">{uniq('work_type').map((v) => <option key={v} value={v} />)}</datalist></div>
          <div className="fld"><label>Подпроект</label>
            <input className="inp" list="sp" value={form.subproject} onChange={(e) => setForm({ ...form, subproject: e.target.value })} />
            <datalist id="sp">{uniq('subproject').map((v) => <option key={v} value={v} />)}</datalist></div>
          <div className="fld"><label>Начало (ДД.ММ.ГГГГ)</label><input className="inp" value={form.start_plan} onChange={(e) => setForm({ ...form, start_plan: e.target.value })} /></div>
          <div className="fld"><label>Длительность</label><input className="inp" type="number" min="0" value={form.duration_qty} onChange={(e) => setForm({ ...form, duration_qty: +e.target.value })} /></div>
          <div className="fld"><label>Единица</label><select className="inp" value={form.duration_unit} onChange={(e) => setForm({ ...form, duration_unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
          <div className="fld"><label>Статус</label><select className="inp" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {Array.from(new Set(['Не начато', 'В работе', 'Выполнено', ...uniq('status')])).map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
        <div className="sec">
          <h4>Зависимость (необязательно)</h4>
          <div className="two">
            <div className="fld"><label>Зависит от задачи</label>
              <select className="inp" value={form.depends_on} onChange={(e) => setForm({ ...form, depends_on: e.target.value })}>
                <option value="">— нет —</option>
                {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
              </select></div>
            <div className="fld"><label>Тип связи</label><select className="inp" value={form.link_type} onChange={(e) => setForm({ ...form, link_type: e.target.value })}>
              {LINKS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></div>
          </div>
          <div className="fld" style={{ maxWidth: 200 }}><label>Лаг, дней</label>
            <input className="inp" type="number" disabled={form.link_type === 'NONE'} value={form.link_type === 'NONE' ? 0 : form.lag} onChange={(e) => setForm({ ...form, lag: +e.target.value })} /></div>
          {form.link_type === 'NONE' && <div className="muted">Связь «Нет связи» сохраняется, но даты не сдвигает.</div>}
        </div>
        <div className="foot"><button className="btn" onClick={onCancel}>Отмена</button><button className="btn primary" onClick={onCreate} disabled={busy}>Создать задачу</button></div>
      </div>
    </div>
  );
}

export function LinkModal({ form, setForm, merged, onCancel, onAdd, busy }) {
  if (!form) return null;
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal" style={{ width: 'min(620px,96vw)' }}>
        <h2>Зависимость между задачами</h2>
        <div className="sub">FS — преемник стартует после финиша предшественника. «Нет связи» — запись без влияния на даты.</div>
        <div className="fld"><label>Задача (преемник)</label>
          <select className="inp" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })}>
            <option value="">— выберите —</option>
            {merged.map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
          </select></div>
        <div className="fld"><label>Зависит от</label>
          <select className="inp" value={form.depends} onChange={(e) => setForm({ ...form, depends: e.target.value })}>
            <option value="">— выберите —</option>
            {merged.filter((t) => String(t.number) !== String(form.number)).map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
          </select></div>
        <div className="two">
          <div className="fld"><label>Тип связи</label><select className="inp" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {LINKS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></div>
          <div className="fld"><label>Лаг, дней</label><input className="inp" type="number" disabled={form.type === 'NONE'} value={form.type === 'NONE' ? 0 : form.lag} onChange={(e) => setForm({ ...form, lag: +e.target.value })} /></div>
        </div>
        <div className="foot"><button className="btn" onClick={onCancel}>Отмена</button><button className="btn primary" onClick={onAdd} disabled={busy}>Добавить связь</button></div>
      </div>
    </div>
  );
}

export function RespModal({ resps, form, setForm, onSave, onDelete, onImport, onClose, err, clearErr, busy, folder }) {
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <h2>Справочник ответственных</h2>
        <div className="sub">Таблица responsibles общей базы «{folder}». Переименование обновляет назначения в задачах.</div>
        {err && <div className="ribbon err">Ошибка: {err}<button className="x" onClick={clearErr}>×</button></div>}
        <RespEditor form={form} setForm={setForm} onSave={onSave} onImport={onImport} busy={busy} />
        <div className="sec">
          <h4>Все ответственные ({resps.length})</h4>
          <table><thead><tr><th>ФИО</th><th>Должность</th><th>Контакты</th><th>Задач</th><th></th></tr></thead><tbody>
            {resps.map((r) => (
              <tr key={r.id} className={form.id === r.id ? 'on' : ''}>
                <td style={{ color: '#e9f0fa' }}>{r.name}</td><td>{r.position || '—'}</td>
                <td className="muted">{[r.email, r.phone].filter(Boolean).join(' · ') || '—'}</td>
                <td><span className={'tag ' + (r.tasks ? 'done' : '')}>{r.tasks}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn sm" onClick={() => setForm({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '' })}>Изменить</button>{' '}
                  <button className="btn sm danger" onClick={() => onDelete(r)}>Удалить</button>
                </td>
              </tr>
            ))}
            {!resps.length && <tr><td colSpan="5" className="muted">Пока пусто — нажмите «Импорт из задач».</td></tr>}
          </tbody></table>
        </div>
        <div className="foot"><button className="btn" onClick={onClose}>Закрыть</button></div>
      </div>
    </div>
  );
}