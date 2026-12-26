const { SCHEMA, COLS } = require('./schema');
const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
  ? crypto.randomUUID()
  : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const check = (e) => { if (!COLS[e]) throw new Error('Неизвестная сущность: ' + e); };
const pick = (e, row) => { const o = {}; COLS[e].forEach((c) => { o[c] = row[c] === undefined ? null : row[c]; }); return o; };

async function init(d) { await d.exec(SCHEMA); }
async function getMeta(d, k, def = null) { const r = await d.all('SELECT v FROM meta WHERE k=?', [k]); return r.length ? r[0].v : def; }
async function setMeta(d, k, v) {
  await d.run('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, v === null ? null : String(v)]);
}
async function deviceId(d) { let id = await getMeta(d, 'device'); if (!id) { id = uid(); await setMeta(d, 'device', id); } return id; }
async function list(d, e) { check(e); return d.all(`SELECT * FROM ${e} WHERE _del=0`); }

async function upsert(d, e, row, t, del) {
  const v = pick(e, row); const id = v.id || uid(); v.id = id;
  const cols = COLS[e]; const rest = cols.filter((c) => c !== 'id');
  const found = await d.all(`SELECT id FROM ${e} WHERE id=?`, [id]);
  if (found.length) {
    await d.run(`UPDATE ${e} SET ${rest.map((c) => c + '=?').join(',')}, _t=?, _del=? WHERE id=?`,
      [...rest.map((c) => v[c]), t, del, id]);
  } else {
    await d.run(`INSERT INTO ${e}(${cols.join(',')},_t,_del) VALUES(${Array(cols.length + 2).fill('?').join(',')})`,
      [...cols.map((c) => v[c]), t, del]);
  }
  return (await d.all(`SELECT * FROM ${e} WHERE id=?`, [id]))[0];
}
async function addOp(d, op) {
  await d.run('INSERT OR IGNORE INTO ops(id,t,dev,e,k,op,v) VALUES(?,?,?,?,?,?,?)',
    [op.id, op.t, op.dev, op.e, op.k, op.op, JSON.stringify(op.v)]);
}
async function save(d, e, row, dev) {
  check(e);
  const t = Date.now();
  const full = await upsert(d, e, row, t, 0);
  await addOp(d, { id: uid(), t, dev, e, k: full.id, op: 'set', v: pick(e, full) });
  return full;
}
async function remove(d, e, id, dev) {
  check(e);
  const t = Date.now();
  await d.run(`UPDATE ${e} SET _del=1,_t=? WHERE id=?`, [t, id]);
  await addOp(d, { id: uid(), t, dev, e, k: id, op: 'del', v: { id } });
  return { deleted: id };
}
async function applyRemote(d, op) {
  if (!op || !COLS[op.e] || !op.k) return 0;
  const seen = await d.all('SELECT id FROM ops WHERE id=?', [op.id]);
  if (seen.length) return 0;
  const cur = await d.all(`SELECT _t FROM ${op.e} WHERE id=?`, [op.k]);
  if (!cur.length || cur[0]._t <= op.t) {
    if (op.op === 'del') {
      if (cur.length) await d.run(`UPDATE ${op.e} SET _del=1,_t=? WHERE id=?`, [op.t, op.k]);
      else await upsert(d, op.e, { id: op.k }, op.t, 1);
    } else {
      await upsert(d, op.e, Object.assign({}, op.v, { id: op.k }), op.t, 0);
    }
  }
  await addOp(d, op);
  return 1;
}
module.exports = { uid, init, list, save, remove, applyRemote, getMeta, setMeta, deviceId, addOp };
