import React from 'react';
const D = 86400000;
const d0 = (s) => new Date(s + 'T00:00:00Z').getTime();
export default function Gantt({ plan }) {
  if (!plan || !plan.tasks?.length) return <div className="card">Нет задач для отображения</div>;
  const ts = plan.tasks;
  const min = Math.min(...ts.map((t) => d0(t.level_start)));
  const max = Math.max(...ts.map((t) => d0(t.level_end)), d0(plan.deadline));
  const days = Math.max(1, Math.round((max - min) / D) + 1);
  const W = Math.max(700, days * 12), RH = 24, LEFT = 260, H = ts.length * RH + 40;
  const x = (s) => LEFT + ((d0(s) - min) / D) * ((W - LEFT) / days);
  const dl = x(plan.deadline);
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <b>Диаграмма Ганта</b> (красный — критический путь, пунктир — жёсткий срок)
      <svg width={W} height={H}>
        <line x1={dl} y1={0} x2={dl} y2={H} stroke="#b91c1c" strokeDasharray="5 4" />
        {ts.map((t, i) => {
          const y = i * RH + 20, x1 = x(t.level_start), x2 = x(t.level_end) + (W - LEFT) / days;
          return (
            <g key={t.id}>
              <text x={4} y={y + 14} fontSize="12">{t.name.slice(0, 34)}</text>
              <rect x={x1} y={y + 3} width={Math.max(3, x2 - x1)} height={RH - 9} rx="3"
                    fill={t.critical ? '#dc2626' : '#2563eb'} opacity={t.shift_days > 0 ? 0.75 : 1}>
                <title>{t.stage_ru + ' | ' + t.level_start + ' → ' + t.level_end + ' | резерв ' + t.slack + ' дн.'}</title>
              </rect>
              <text x={x2 + 5} y={y + 14} fontSize="10" fill="#475569">{t.duration_days}д</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
