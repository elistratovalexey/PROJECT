import React, { useState } from 'react';

export function Sw({ on, set, amber, children }) {
  return (
    <span className={'sw' + (amber ? ' amber' : '') + (on ? ' on' : '')} role="switch" aria-checked={on} tabIndex={0}
      onClick={() => set(!on)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(!on); } }}>
      <i />{children}
    </span>
  );
}

export function Sec({ title, count, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="sec">
      <button className={'sec-h' + (open ? ' open' : '')} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="ar">▶</span>{title}{count != null && <span className="cnt">{count}</span>}
      </button>
      {open && <div className="sec-b">{children}</div>}
    </div>
  );
}

export function RespCombo({ value, onChange, names, onAdd }) {
  return (
    <div className="combo">
      <select className="inp" value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">— не назначен —</option>
        {(names || []).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <button className="btn icon cyan" title="Справочник ответственных" onClick={onAdd}>＋</button>
    </div>
  );
}