import React from 'react';
import { D, clean, ru, t0, hue, datesOf } from './lib.js';

export default function Gantt({ plan, rows, view, innerRef }) {
  const items = rows.map((r) => ({ r, d: datesOf(r.node, view.mode), p: datesOf(r.node, 'plan') })).filter((x) => x.d.s && x.d.e);
  if (!plan || !items.length) return <div className="empty"><b>Нет задач с датами</b>Укажите «Начало план» и длительность — график построится сам.</div>;
  const all = items.flatMap((x) => [t0(x.d.s), t0(x.d.e), x.p.s ? t0(x.p.s) : NaN, x.p.e ? t0(x.p.e) : NaN]).filter((v) => !isNaN(v));
  const min = Math.min(...all), max = Math.max(...all, t0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const dw = view.dayW, rh = view.rowH, L = view.labels ? 226 : 26;
  const W = Math.max(640, L + days * dw + 26), H = items.length * rh + 34;
  const x = (v) => L + ((v - min) / D) * dw;
  const today = new Date().toISOString().slice(0, 10);
  const step = Math.max(7, Math.round(30 / dw) * 7);
  const ticks = []; for (let i = 0; i < days; i += step) ticks.push(i);
  return (
    <div className="gwrap">
      <svg ref={innerRef} width={W} height={H} style={{ display: 'block' }}>
        <rect x="0" y="0" width={W} height={H} fill="#0a0f16" />
        {view.grid && ticks.map((i) => (
          <g key={i}>
            <line x1={L + i * dw} y1="18" x2={L + i * dw} y2={H} stroke="#1c2836" />
            <text x={L + i * dw + 3} y="12" fontSize="9.5" fill="#6f849e">{new Date(min + i * D).toISOString().slice(8, 10)}.{new Date(min + i * D).toISOString().slice(5, 7)}</text>
          </g>
        ))}
        {t0(today) >= min && t0(today) <= max && <line x1={x(t0(today))} y1="16" x2={x(t0(today))} y2={H} stroke="#22d3ee" strokeWidth="1.2" strokeDasharray="3 3" opacity=".85" />}
        <line x1={x(t0(plan.deadline))} y1="16" x2={x(t0(plan.deadline))} y2={H} stroke="#ff4d5e" strokeWidth="1.4" strokeDasharray="6 4" />
        <text x={x(t0(plan.deadline)) - 4} y="12" fontSize="9.5" fill="#ff8a94" textAnchor="end">срок</text>
        {items.map(({ r, d, p }, i) => {
          const t = r.node, y = 22 + i * rh, bh = Math.max(8, rh - 12);
          const a = x(t0(d.s)), b = x(t0(d.e)) + dw, w = Math.max(4, b - a);
          return (
            <g key={t.id}>
              {view.labels && <text x={8 + r.depth * 11} y={y + bh / 2 + 4} fontSize="11" fill={t.critical ? '#ffb3ba' : '#b6c6dc'}>{clean(t.name).slice(0, 27)}</text>}
              {view.ghost && p.s && p.e && view.mode !== 'plan' && (
                <rect x={x(t0(p.s))} y={y + bh - 3} width={Math.max(3, x(t0(p.e)) + dw - x(t0(p.s)))} height="3" rx="1.5" fill="#7f93ad" opacity=".55">
                  <title>План: {ru(p.s)} → {ru(p.e)}</title>
                </rect>
              )}
              <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill={t.critical ? '#ff4d5e' : hue(t)} opacity={t.progress >= 100 ? .5 : .92}>
                <title>{clean(t.name)} · {t.stage_ru || t.stage} · {ru(d.s)} → {ru(d.e)} · резерв {t.slack == null ? '—' : t.slack} дн.</title>
              </rect>
              <rect x={a} y={y} width={w * Math.min(1, (t.progress || 0) / 100)} height={bh} rx={Math.min(5, bh / 2)} fill="#fff" opacity=".22" />
              {t.critical && <rect x={a} y={y} width={w} height={bh} rx={Math.min(5, bh / 2)} fill="none" stroke="#ffd0d5" />}
              {view.labels && w > 34 && <text x={b + 5} y={y + bh / 2 + 4} fontSize="9.5" fill="#7f93ad">{t.duration_days}д</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}