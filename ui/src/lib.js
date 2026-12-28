export const D = 86400000;
export const clean = (s) => { const v = String(s == null ? '' : s); const r = v.replace(/^\s*(?:№\s*)?\d+(?:\.\d+)*[.)]?\s+/, '').trim(); return r || v; };
export const tidy = (s) => String(s == null ? '' : s).replace(/undefined/g, '—');
export const dt = (s) => {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s));
  return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : null;
};
export const iso = (d) => d.toISOString().slice(0, 10);
export const ru = (s) => { const d = dt(s); return d ? iso(d).split('-').reverse().join('.') : '—'; };
export const t0 = (s) => { const d = dt(s); return d ? d.getTime() : NaN; };
export const isWork = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
export const addW = (s, n) => { const d = dt(s); if (!d) return null; let k = 0; const step = n < 0 ? -1 : 1; while (k < Math.abs(n)) { d.setUTCDate(d.getUTCDate() + step); if (isWork(d)) k++; } return iso(d); };
export const diffW = (a, b) => { const x = dt(a), y = dt(b); if (!x || !y) return 0; let n = 0, cur = new Date(x.getTime()); const dir = y > x ? 1 : -1; let g = 0; while (cur.getTime() !== y.getTime() && g++ < 4000) { cur.setUTCDate(cur.getUTCDate() + dir); if (isWork(cur)) n += dir; } return n; };
export const initials = (n) => String(n || '?').trim().split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
export const HUE = { design:'#2f7dff', materials:'#a78bfa', procure_long:'#22d3ee', procure_short:'#38bdf8', manufacturing:'#f7b32b',
  assembly:'#fb923c', testing:'#f472b6', transport:'#94a3b8', installation:'#2fd07a', commissioning:'#4ade80', software:'#c084fc', acceptance:'#facc15' };
export const hue = (t) => HUE[t.stage] || '#2f7dff';
export const LINKS = [['FS', 'Окончание → начало'], ['SS', 'Начало → начало'], ['FF', 'Окончание → окончание'], ['SF', 'Начало → окончание'], ['NONE', 'Нет связи']];
export const linkLabel = (t) => (LINKS.find((x) => x[0] === t) || [t, ''])[1];
export const UNITS = ['Календарные дни', 'Рабочие дни', 'Недели'];
export const linkId = (l) => (l.raw_id != null ? l.raw_id : Number(String(l.id).replace(/^ln/, '')));
export const PLAN_KEYS = ['es', 'ef', 'ls', 'lf', 'slack', 'critical', 'level_start', 'level_end', 'stage_ru'];
export const download = (name, text, type) => {
  const url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
export const datesOf = (t, mode) => {
  if (!t) return { s: null, e: null };
  if (mode === 'plan') return { s: t.start_plan || null, e: t.end_plan || null };
  if (mode === 'cpm') return { s: t.es || t.level_start || t.start_plan || null, e: t.ef || t.level_end || t.end_plan || null };
  return { s: t.level_start || t.es || t.start_plan || null, e: t.level_end || t.ef || t.end_plan || null };
};