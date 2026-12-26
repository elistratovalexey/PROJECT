const j = async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || r.statusText); return d; };
export const api = {
  get: (p) => fetch('/api' + p).then(j),
  post: (p, b) => fetch('/api' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(j),
  patch: (p, b) => fetch('/api' + p, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(j),
  del: (p) => fetch('/api' + p, { method: 'DELETE' }).then(j)
};
