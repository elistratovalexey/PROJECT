// PM_STEP7: синхронизация базы Basa_project по протоколу cloud_sync.py
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const os = require('os');
const Database = require('better-sqlite3');

const SKIP = new Set(['sqlite_sequence', 'sqlite_stat1']);
const KEYS = {
  projects: ['name'], plan_fact: ['project_id', 'number'],
  pm_fields: ['entity', 'key'], pm_schema_version: ['version'],
  subprojects: ['name', 'project_name'], work_types: ['name'], work_statuses: ['name'],
  sync_tombstones: ['tbl', 'row_key'], sync_log: ['id']
};
const TS = ['updated_at', 'receipt_date', 'order_date', 'date', 'payment_date', 'ts', 'contract_date'];
const ident = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);
const norm = (v) => (v === null || v === undefined) ? '' : String(v).trim();
const keyOf = (row, keys) => keys.map((k) => norm(row[k])).join('\u0001');
const tsOf = (row) => { for (const c of TS) if (row[c]) return String(row[c]); return ''; };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const tablesOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name).filter((n) => !SKIP.has(n) && ident(n));
const colsOf = (db, t) => db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name);
const readTable = (db, t, cs, keys) => {
  const m = new Map();
  const sql = 'SELECT ' + cs.map((c) => '"' + c + '"').join(',') + ' FROM "' + t + '"';
  for (const r of db.prepare(sql).all()) m.set(keyOf(r, keys), r);
  return m;
};
const equalRow = (a, b, cs) => cs.every((c) => norm(a[c]) === norm(b[c]));

function davClient(cfg) {
  const base = (cfg.url || 'https://webdav.cloud.mail.ru').replace(/\/+$/, '');
  const root = String(cfg.root || 'BasaProject').replace(/^\/+|\/+$/g, '');
  const auth = 'Basic ' + Buffer.from(cfg.user + ':' + cfg.pass, 'utf8').toString('base64');
  const url = (p) => base + '/' + root + '/' + p;
  async function req(method, p, body, headers) {
    const r = await fetch(url(p), { method, headers: Object.assign({ Authorization: auth, 'User-Agent': 'ProjectManager-Sync/1.0' }, headers || {}), body });
    if (r.status === 412) { const e = new Error('REMOTE_CHANGED'); e.code = 412; throw e; }
    return r;
  }
  return {
    async mkdir(p) { const r = await req('MKCOL', p); if (![200,201,204,301,405,409].includes(r.status)) throw new Error('MKCOL ' + p + ' → ' + r.status); },
    async head(p) { const r = await req('HEAD', p); if (!r.ok) return null; return { etag: (r.headers.get('etag') || '').replace(/"/g, ''), size: Number(r.headers.get('content-length') || 0) }; },
    async getText(p) { const r = await req('GET', p); return r.ok ? r.text() : ''; },
    async getBinary(p) { const r = await req('GET', p); if (!r.ok) throw new Error('GET ' + p + ' → ' + r.status); return Buffer.from(await r.arrayBuffer()); },
    async putBinary(p, buf, ifMatch) {
      const h = { 'Content-Type': 'application/octet-stream' };
      if (ifMatch) h['If-Match'] = '"' + ifMatch + '"';
      const r = await req('PUT', p, buf, h);
      if (![200,201,204].includes(r.status)) throw new Error('PUT ' + p + ' → ' + r.status);
      return (r.headers.get('etag') || '').replace(/"/g, '');
    },
    async del(p) { await req('DELETE', p); },
    async list(p) {
      const r = await req('PROPFIND', p, '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><getetag/></prop></propfind>', { Depth: '1', 'Content-Type': 'application/xml' });
      if (!r.ok) return [];
      const xml = await r.text(); const out = []; const re = /<[^>]*href[^>]*>([^<]+)<\/[^>]*href>/gi; let m;
      while ((m = re.exec(xml))) { const n = decodeURIComponent(m[1]).split('/').filter(Boolean).pop(); if (n && /\.gz$/i.test(n)) out.push(n); }
      return Array.from(new Set(out));
    }
  };
}

function unionSchema(local, remote) {
  const added = [];
  const lt = new Set(tablesOf(local));
  for (const t of tablesOf(remote)) {
    if (!lt.has(t)) continue;
    const have = new Set(colsOf(local, t));
    for (const c of remote.prepare('PRAGMA table_info("' + t + '")').all()) {
      if (have.has(c.name) || !ident(c.name)) continue;
      let typ = String(c.type || 'TEXT').toUpperCase();
      if (!['TEXT','INTEGER','REAL','NUMERIC','BLOB'].includes(typ)) typ = 'TEXT';
      local.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + c.name + '" ' + typ + ' DEFAULT ""');
      added.push(t + '.' + c.name);
    }
  }
  return added;
}

function computeMerge(local, remote, base) {
  const ops = [], conflicts = [];
  const lt = tablesOf(local), rt = new Set(tablesOf(remote));
  const bt = base ? new Set(tablesOf(base)) : new Set();
  for (const t of lt) {
    if (!rt.has(t)) continue;
    const lc = colsOf(local, t), rc = new Set(colsOf(remote, t));
    const cs = lc.filter((c) => rc.has(c));
    const keys = (KEYS[t] || ['id']).filter((k) => cs.includes(k));
    if (!keys.length || !cs.length) continue;
    const L = readTable(local, t, cs, keys), R = readTable(remote, t, cs, keys);
    const hasBase = !!(base && bt.has(t));
    const bcols = hasBase ? new Set(colsOf(base, t)) : null;
    const cmp = hasBase ? cs.filter((c) => bcols.has(c)) : cs;
    const bcs = hasBase ? Array.from(new Set(keys.concat(cmp))) : [];
    const B = (hasBase && bcs.length) ? readTable(base, t, bcs, keys) : null;
    const all = new Set([...L.keys(), ...R.keys()]);
    for (const k of all) {
      const l = L.get(k), r = R.get(k), b = B ? B.get(k) : undefined;
      if (l && r && equalRow(l, r, cs)) continue;
      const upsert = (row) => ops.push({ op: 'upsert', table: t, cols: cs, keys: keys, values: cs.map((c) => row[c]) });
      if (!B) {
        if (!l) upsert(r);
        else if (!r) upsert(l);
        else { conflicts.push({ table: t, key: k }); upsert(tsOf(r) > tsOf(l) ? r : l); }
        continue;
      }
      const lEqB = (l && b) ? equalRow(l, b, cmp) : (!l && !b);
      const rEqB = (r && b) ? equalRow(r, b, cmp) : (!r && !b);
      if (lEqB && !rEqB) {
        if (!r) ops.push({ op: 'delete', table: t, keys, key_values: k.split('\u0001') });
        else upsert(r);
      } else if (rEqB && !lEqB) {
        continue;
      } else if (l && r && !equalRow(l, r, cs)) {
        conflicts.push({ table: t, key: k }); upsert(tsOf(r) > tsOf(l) ? r : l);
      } else if (!l && r) upsert(r);
      else if (l && !r) ops.push({ op: 'delete', table: t, keys, key_values: k.split('\u0001') });
    }
  }
  return { ops, conflicts };
}

const PRIORITY = { projects: 0, responsibles: 0, work_types: 0, work_statuses: 0, subprojects: 0,
  nomenclature: 0, suppliers: 0, manufacturers: 0, pm_fields: 0, orders: 1, plan_fact: 1,
  purchase_specifications: 1, specifications: 1, bom_kits: 1, order_items: 3, plan_fact_links: 3,
  purchase_spec_items: 3, purchase_payments: 3, bom_items: 3, payments: 3, purchases: 2 };
const prio = (t) => (PRIORITY[t] == null ? 2 : PRIORITY[t]);
const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';

function upsertRow(db, o) {
  const cols = o.cols, vals = o.values, keys = o.keys || [];
  const keyIdx = keys.map((k) => cols.indexOf(k)).filter((i) => i >= 0);
  const collist = cols.map(q).join(',');
  const ph = cols.map(() => '?').join(',');
  if (keyIdx.length === keys.length && keys.length) {
    const conflict = keys.map(q).join(',');
    const updates = cols.filter((c) => keys.indexOf(c) < 0).map((c) => q(c) + '=excluded.' + q(c)).join(',');
    const tail = updates ? ' DO UPDATE SET ' + updates : ' DO NOTHING';
    try {
      db.prepare('INSERT INTO ' + q(o.table) + ' (' + collist + ') VALUES (' + ph + ') ON CONFLICT(' + conflict + ')' + tail).run(vals);
      return;
    } catch (err) {
      if (!/ON CONFLICT|no unique|no such|does not match/i.test(String(err && err.message))) throw err;
    }
  }
  if (keyIdx.length) {
    const where = keys.map((k) => q(k) + '=?').join(' AND ');
    const kv = keys.map((k) => vals[cols.indexOf(k)]);
    const r = db.prepare('UPDATE ' + q(o.table) + ' SET ' + cols.map((c) => q(c) + '=?').join(',') + ' WHERE ' + where).run(vals.concat(kv));
    if (r && r.changes) return;
  }
  db.prepare('INSERT INTO ' + q(o.table) + ' (' + collist + ') VALUES (' + ph + ')').run(vals);
}

function applyOps(db, ops) {
  if (!ops.length) return 0;
  try { db.pragma('foreign_keys = OFF'); } catch (e) {}
  const tx = db.transaction((list) => {
    db.pragma('defer_foreign_keys = ON');
    const ups = list.filter((o) => o.op === 'upsert').sort((a, b) => prio(a.table) - prio(b.table));
    const dels = list.filter((o) => o.op === 'delete').sort((a, b) => prio(b.table) - prio(a.table));
    for (const o of ups) upsertRow(db, o);
    for (const o of dels) {
      db.prepare('DELETE FROM ' + q(o.table) + ' WHERE ' + o.keys.map((k) => q(k) + '=?').join(' AND ')).run(o.key_values);
    }
  });
  tx(ops);
  return ops.length;
}
async function ensureLocal(opts) {
  const dir = opts.dir; fs.mkdirSync(dir, { recursive: true });
  const localPath = path.join(dir, 'local.db');
  if (fs.existsSync(localPath)) return localPath;
  const dav = opts.dav || davClient(opts);
  await dav.mkdir('');
  const gz = await dav.getBinary('projects.db.gz');
  fs.writeFileSync(localPath, zlib.gunzipSync(gz));
  fs.copyFileSync(localPath, path.join(dir, 'base.db'));
  const st = { remote_etag: (await dav.head('projects.db.gz') || {}).etag || '' };
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st, null, 2));
  return localPath;
}

async function sync(opts) {
  const dir = opts.dir; fs.mkdirSync(dir, { recursive: true });
  const statePath = path.join(dir, 'state.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {};
  if (!state.device_id) state.device_id = crypto.randomBytes(4).toString('hex');
  const device = opts.device || os.hostname();
  const dav = opts.dav || davClient(opts);
  const localPath = path.join(dir, 'local.db'), basePath = path.join(dir, 'base.db'), remotePath = path.join(dir, 'remote.db');

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await dav.mkdir(''); await dav.mkdir('backups/');
      const lockTxt = await dav.getText('sync.lock');
      if (lockTxt) {
        let lk = null; try { lk = JSON.parse(lockTxt); } catch (e) {}
        if (lk && lk.device_id !== state.device_id && (Date.now() / 1000 - Number(lk.ts || 0)) < 300)
          throw new Error('Занято: ' + (lk.device || 'другое устройство') + ' синхронизируется. Повторите позже.');
      }
      await dav.putBinary('sync.lock', Buffer.from(JSON.stringify({ device, device_id: state.device_id, ts: Date.now() / 1000 })));
      try {
        const meta = await dav.head('projects.db.gz');
        if (meta && (meta.etag !== state.remote_etag || !fs.existsSync(remotePath))) {
          fs.writeFileSync(remotePath, zlib.gunzipSync(await dav.getBinary('projects.db.gz')));
          state.remote_etag = meta.etag;
        }
        if (!fs.existsSync(localPath)) {
          if (fs.existsSync(remotePath)) fs.copyFileSync(remotePath, localPath);
          else throw new Error('Нет ни локальной, ни облачной базы');
        }
        const local = new Database(localPath);
        local.pragma('foreign_keys = OFF');
        const remote = fs.existsSync(remotePath) ? new Database(remotePath, { readonly: true }) : null;
        const base = fs.existsSync(basePath) ? new Database(basePath, { readonly: true }) : null;
        let ops = [], conflicts = [], added = [];
        if (remote) { added = unionSchema(local, remote); const m = computeMerge(local, remote, base); ops = m.ops; conflicts = m.conflicts; }
        applyOps(local, ops);
        const snap = path.join(dir, 'upload.db');
        if (fs.existsSync(snap)) fs.unlinkSync(snap);
        await local.backup(snap);
        local.close(); if (remote) remote.close(); if (base) base.close();
        const changed = sha(fs.readFileSync(snap)) !== (fs.existsSync(basePath) ? sha(fs.readFileSync(basePath)) : '');
        let pushed = false;
        if (changed || ops.length || !meta) {
          const gz = zlib.gzipSync(fs.readFileSync(snap), { level: 6 });
          if (!state.last_backup_ts || Date.now() - state.last_backup_ts > 3600000) {
            const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
            await dav.putBinary('backups/projects_' + stamp + '.db.gz', gz);
            state.last_backup_ts = Date.now();
            const files = (await dav.list('backups/')).filter((n) => n.startsWith('projects_')).sort();
            for (const old of files.slice(0, Math.max(0, files.length - 10))) { try { await dav.del('backups/' + old); } catch (e) {} }
          }
          const etag = await dav.putBinary('projects.db.gz', gz, state.remote_etag || null);
          state.remote_etag = etag || state.remote_etag;
          fs.copyFileSync(snap, basePath);
          pushed = true;
        }
        state.last_sync = new Date().toISOString();
        fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
        return { pushed, ops: ops.length, conflicts: conflicts.length, added, attempt, device_id: state.device_id };
      } finally { try { await dav.del('sync.lock'); } catch (e) {} }
    } catch (e) {
      if (e.code === 412 && attempt < 3) { state.remote_etag = ''; continue; }
      throw e;
    }
  }
  throw new Error('Не удалось синхронизировать за 3 попытки');
}

module.exports = { sync, ensureLocal, computeMerge, applyOps, unionSchema, davClient };