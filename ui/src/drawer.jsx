import React, { useMemo } from 'react';
import { Sw, Sec, RespCombo } from './bits.jsx';
import { clean, ru, t0, addW, diffW, datesOf, UNITS } from './lib.js';

export default function Drawer(props) {
  const { node, plan, merged, allLinks, activeLinks, view, setPeople, calc, setCalc,
    edit, setEdit, startEdit, saveWork, delWork, openTask, openLink, delLink,
    reparent, expandPath, reveal, parentOf, descendants, uniq, respNames, onRespModal, onClose, setTab, toast } = props;
  const noPeople = view.people === 0;
  const byNumber = (n) => merged.find((t) => String(t.number) === String(n));

  const b = useMemo(() => {
    if (!node || !plan) return null;
    const dur = Number(calc.dur != null ? calc.dur : (node.duration_days || 1)) || 1;
    const planStart = node.start_plan || plan.start_date;
    const factor = Math.max(0, Math.min(100, Number(view.people))) / 100;
    const preds = activeLinks.filter((l) => l.succ_id === node.id).map((l) => {
      const p = merged.find((t) => t.id === l.pred_id);
      const pd = datesOf(p, factor > 0 ? 'level' : 'cpm');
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
    let esBase = null, driver = null;
    cands.forEach((c) => { if (!esBase || t0(c.v) > t0(esBase)) { esBase = c.v; driver = c; } });
    const levFull = (node.level_start && node.es) ? Math.max(0, diffW(node.es, node.level_start)) : 0;
    const levApplied = Math.round(levFull * factor);
    const esFinal = esBase ? addW(esBase, levApplied) : null;
    return { dur, planStart, preds, esBase, driver, levFull, levApplied,
      efBase: esBase ? addW(esBase, dur) : null, esFinal, efFinal: esFinal ? addW(esFinal, dur) : null };
  }, [node, plan, merged, activeLinks, calc, view.people]);

  const incoming = allLinks.filter((l) => l.succ_id === node.id);
  const outgoing = allLinks.filter((l) => l.pred_id === node.id);
  const par = parentOf(node);
  const share = b && b.levFull ? (b.levApplied / Math.max(1, b.levFull + b.dur)) * 100 : 0;

  return (
    <section className="drawer">
      <div className="dhead">
        <div className="grow">
          <h2>{clean(node.name)}</h2>
          <div className="sub">
            <span>№ {node.number} · {node.work_type || node.stage_ru || 'задача'}</span>
            {noPeople ? <span className="tag warn">без людей</span> : (view.people < 100 ? <span className="tag warn">люди {view.people}%</span> : <span className="tag done">с людьми</span>)}
          </div>
        </div>
        <button className="chev" title="Закрыть карточку" onClick={onClose}>✕</button>
      </div>

      <Sec title="Сроки и расчёт">
        <div className="meta">
          <u>План</u><b>{ru(node.start_plan)} → {ru(node.end_plan)}</b>
          <u>Расчёт CPM</u><b style={{ color: '#bcd6ff' }}>{ru(node.es)} → {ru(node.ef)}</b>
          <u>С людьми</u><b className={noPeople ? 'off' : ''} style={{ color: '#22d3ee' }}>{ru(node.level_start)} → {ru(node.level_end)}</b>
          <u>Факт</u><b>{ru(node.start_fact)} → {ru(node.end_fact)}</b>
          <u>Резерв</u><b style={{ color: node.critical ? '#ffb3ba' : '#a9f0cb' }}>{node.slack == null ? '—' : node.slack + ' дн.'}</b>
        </div>
        {b && (
          <div className={'calc' + (noPeople ? ' nopeople' : '')}>
            <div className="r"><span className="k">Плановое начало</span><span className="v">{ru(b.planStart)}</span></div>
            {!b.preds.length && <div className="r"><span className="k">Предшественники</span><span className="v">нет</span></div>}
            {b.preds.map((x) => (
              <div className="r" key={x.l.id}>
                <span className="k"><span className={'tag ' + String(x.l.type).toLowerCase()}>{x.l.type}</span> {clean(x.p ? x.p.name : x.l.dep_name)}<br />
                  <span style={{ fontSize: 11 }}>{x.rule || 'нет дат у предшественника'}</span></span>
                <span className="v">{x.limit ? ru(x.limit) : '—'}</span>
              </div>
            ))}
            <div className="r"><span className="k">Начало без людей = max(ограничения)</span><span className="v hi">{ru(b.esBase)}</span></div>
            <div className="r"><span className="k">Длительность</span><span className="v">{b.dur} раб. дн.</span></div>
            <div className="r"><span className="k">Окончание без людей</span><span className="v">{ru(b.efBase)}</span></div>
            <div className={'r' + (noPeople ? ' off' : '')}><span className="k">Сдвиг из-за загрузки людей</span><span className="v warnv">+{b.levFull} раб. дн.</span></div>
            <div className="r"><span className="k">Применено сдвига ({view.people}%)</span><span className="v">{b.levApplied} раб. дн.</span></div>
            <div className="pbar"><i className="base" style={{ width: (100 - share) + '%' }} /><i className="shift" style={{ width: share + '%' }} /></div>
            <div className="plegend"><span><i style={{ background: 'linear-gradient(90deg,#2f7dff,#22d3ee)' }} />работа</span><span><i style={{ background: 'linear-gradient(90deg,#f7b32b,#ff4d5e)' }} />ожидание исполнителя</span></div>
            <div className="r" style={{ marginTop: 6 }}><span className="k">Итоговое начало</span><span key={'s' + b.esFinal + view.people} className="v hi pop">{ru(b.esFinal)}</span></div>
            <div className="r"><span className="k">Итоговое окончание</span><span key={'e' + b.efFinal + view.people} className="v hi pop">{ru(b.efFinal)}</span></div>
            <div className="formula"><b>ES</b> = max(план{b.preds.length ? ', предшественники' : ''}) + сдвиг людей × {view.people}%<br /><b>EF</b> = ES + длительность (раб. дни) · FS: финиш + лаг + 1 · SS: старт + лаг</div>
            {noPeople ? (
              <div className="shift ok">Люди не учитываются: расчёт только по плану и зависимостям. Ожидание исполнителя ({b.levFull} раб. дн.) исключено.</div>
            ) : b.driver && b.esBase && b.planStart && t0(b.esBase) > t0(b.planStart) ? (
              <div className="shift">Начало сдвинуто с {ru(b.planStart)} на {ru(b.esBase)} — ограничение: {b.driver.why}.</div>
            ) : (
              <div className="shift ok">Расчёт стартует от плановой даты {ru(b.planStart)}.</div>
            )}
            <div className="switches">
              <Sw amber on={noPeople} set={(v) => setPeople(v ? 0 : 100)}>Не учитывать людей</Sw>
              <div className="sliderrow">
                <input type="range" min="0" max="100" step="5" value={view.people} onChange={(e) => setPeople(e.target.value)} aria-label="Влияние загрузки людей" />
                <span className={'val' + (noPeople ? ' zero' : '')}>{view.people}%</span>
              </div>
              <div className="muted">{noPeople ? '0% — исполнители не влияют на даты' : view.people === 100 ? '100% — полное выравнивание по исполнителям' : 'Частичный учёт: сдвиг применён на ' + view.people + '%'}</div>
              <Sw on={calc.preds} set={(v) => setCalc({ ...calc, preds: v })}>Учитывать предшественников</Sw>
              <Sw on={calc.notBefore} set={(v) => setCalc({ ...calc, notBefore: v })}>Не раньше планового начала</Sw>
            </div>
            <div className="fld" style={{ marginTop: 10 }}>
              <label>Длительность для сценария: {b.dur} раб. дн.</label>
              <input className="rng" type="range" min="1" max="180" value={b.dur} onChange={(e) => setCalc({ ...calc, dur: +e.target.value })} />
            </div>
            <div className="drow">
              <button className="btn sm" onClick={() => { setCalc({ preds: true, notBefore: true, dur: null }); setPeople(100); }}>Сбросить сценарий</button>
              <button className="btn sm cyan" onClick={() => { setTab('plan'); toast({ text: noPeople ? 'График показывает расчёт без людей' : 'График показывает расчёт с людьми' }); }}>Показать на графике</button>
            </div>
          </div>
        )}
      </Sec>

      <Sec title="Правка задачи">
        {!edit ? (
          <div className="drow" style={{ marginTop: 0 }}>
            <button className="btn primary" onClick={startEdit}>Изменить</button>
            <button className="btn green" onClick={() => openTask(node)}>＋ Подзадача</button>
            <button className="btn danger" onClick={delWork}>Удалить</button>
          </div>
        ) : (
          <>
            <div className="fld"><label>Наименование</label><input className="inp" value={edit.patch.name} onChange={(e) => setEdit({ ...edit, patch: { ...edit.patch, name: e.target.value } })} /></div>
            <div className="fld"><label>Ответственный</label><RespCombo value={edit.patch.responsible} names={respNames} onAdd={onRespModal} onChange={(v) => setEdit({ ...edit, patch: { ...edit.patch, responsible: v } })} /></div>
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

      <Sec title="Иерархия" count={'подзадач: ' + descendants(node.id).size} defaultOpen={false}>
        <div className="fld"><label>Входит в задачу</label>
          <select className="inp" value={par ? par.number : ''} onChange={(e) => { const v = e.target.value; reparent(node.id, v ? (byNumber(v) || {}).id || null : null); }}>
            <option value="">— корневая задача —</option>
            {merged.filter((t) => t.id !== node.id && !descendants(node.id).has(t.id)).map((t) => <option key={t.id} value={t.number}>{clean(t.name)}</option>)}
          </select></div>
        <div className="drow" style={{ marginTop: 0 }}>
          <button className="btn sm" disabled={!par} onClick={() => reparent(node.id, null)}>Сделать корневой</button>
          <button className="btn sm" onClick={() => { expandPath(node.id); reveal(node.id); }}>Показать в дереве</button>
        </div>
        <div className="muted" style={{ marginTop: 8 }}>{par ? 'Сейчас входит в «' + clean(par.name) + '».' : 'Сейчас корневая задача.'} Иерархия не влияет на расчёт дат.</div>
      </Sec>

      <Sec title="Зависимости" count={incoming.length}>
        {incoming.map((l) => (
          <div className="dep" key={l.id}>
            <span className={'tag ' + String(l.type).toLowerCase()}>{l.type}</span>
            <span className="t" title={clean(l.dep_name)}>{clean(l.dep_name)}</span>
            <span className="muted">{l.type === 'NONE' ? 'не влияет' : (l.lag || 0) + ' дн.'}</span>
            <button className="btn sm danger" onClick={() => delLink(l)}>×</button>
          </div>
        ))}
        {!incoming.length && <div className="muted" style={{ marginBottom: 8 }}>Задача ни от чего не зависит.</div>}
        <button className="btn sm cyan" onClick={() => openLink(node.number)}>＋ Зависимость</button>
        {outgoing.length > 0 && <div className="muted" style={{ marginTop: 8 }}>От этой задачи зависят: {outgoing.map((l) => clean(l.work_name) + ' (' + l.type + ')').join(', ')}</div>}
      </Sec>
    </section>
  );
}