import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, Modal, StyleSheet, ActivityIndicator, Linking, Share, StatusBar, Dimensions } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
const pako = require('pako');
const repo = require('./core/repo');
const { createApi } = require('./core/api');
const { createWebDAV, b64 } = require('./core/webdav');
const basa = require('./core/basa');
const basaWrite = require('./core/basa-write');
const basaExtra = require('./core/basa-extra');
const basaFields = require('./core/basa-fields');
const updater = require('./core/updater');
const tree = require('./core/tree');

const VERSION = '3.6.0';
const C = {
  bg: '#070b12', bg2: '#0b1119', surf: '#101a26', surf2: '#16222f', over: '#1d2937',
  line: '#22334a', line2: '#2f4560', ink: '#e9f0fa', ink2: '#b6c6dc', mut: '#7f93ad',
  blue: '#2f7dff', cyan: '#22d3ee', amber: '#f7b32b', red: '#ff4d5e', green: '#2fd07a', violet: '#a78bfa', magenta: '#f472b6'
};
const THEMES = [C.blue, C.cyan, C.violet, C.magenta, C.green, C.amber];
const HUE = { design: C.blue, materials: C.violet, procure_long: C.cyan, procure_short: '#38bdf8', manufacturing: C.amber,
  assembly: '#fb923c', testing: C.magenta, transport: '#94a3b8', installation: C.green, commissioning: '#4ade80', software: '#c084fc', acceptance: '#facc15' };
const UNITS = ['Календарные дни', 'Рабочие дни', 'Недели'];
const LINKS = [['FS', 'финиш → старт'], ['SS', 'старт → старт'], ['FF', 'финиш → финиш'], ['SF', 'старт → финиш'], ['NONE', 'нет связи']];
const D = 86400000;

const clean = (s) => { const v = String(s == null ? '' : s); const r = v.replace(/^\s*(?:№\s*)?\d+(?:\.\d+)*[.)]?\s+/, '').trim(); return r || v; };
const dt = (s) => { if (!s) return null; let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s)); return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : null; };
const iso = (d) => d.toISOString().slice(0, 10);
const ru = (s) => { const d = dt(s); return d ? iso(d).split('-').reverse().join('.') : '—'; };
const t0 = (s) => { const d = dt(s); return d ? d.getTime() : NaN; };
const isWork = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
const addW = (s, n) => { const d = dt(s); if (!d) return null; let k = 0; const st = n < 0 ? -1 : 1; while (k < Math.abs(n)) { d.setUTCDate(d.getUTCDate() + st); if (isWork(d)) k++; } return iso(d); };
const diffW = (a, b) => { const x = dt(a), y = dt(b); if (!x || !y) return 0; let n = 0, g = 0; const cur = new Date(x.getTime()); const dir = y > x ? 1 : -1; while (cur.getTime() !== y.getTime() && g++ < 4000) { cur.setUTCDate(cur.getUTCDate() + dir); if (isWork(cur)) n += dir; } return n; };
const datesOf = (t, mode) => { if (!t) return { s: null, e: null };
  if (mode === 'plan') return { s: t.start_plan || null, e: t.end_plan || null };
  if (mode === 'cpm') return { s: t.es || t.level_start || t.start_plan || null, e: t.ef || t.level_end || t.end_plan || null };
  return { s: t.level_start || t.es || t.start_plan || null, e: t.level_end || t.ef || t.end_plan || null }; };
const initials = (n) => String(n || '?').trim().split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const PLAN_KEYS = ['es', 'ef', 'ls', 'lf', 'slack', 'critical', 'level_start', 'level_end', 'stage_ru'];
const B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const b64encBytes = (u8) => { let out = ''; for (let i = 0; i < u8.length; i += 3) { const a = u8[i], b = u8[i + 1], c = u8[i + 2];
  out += B64C[a >> 2] + B64C[((a & 3) << 4) | ((b || 0) >> 4)] + (b === undefined ? '=' : B64C[((b & 15) << 2) | ((c || 0) >> 6)]) + (c === undefined ? '=' : B64C[c & 63]); } return out; };
const b64decBytes = (s) => { const clean = String(s).replace(/[^A-Za-z0-9+/]/g, ''); const out = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let p = 0; for (let i = 0; i < clean.length; i += 4) { const n = (B64C.indexOf(clean[i]) << 18) | (B64C.indexOf(clean[i + 1]) << 12) | ((B64C.indexOf(clean[i + 2]) & 63) << 6) | (B64C.indexOf(clean[i + 3]) & 63);
    out[p++] = (n >> 16) & 255; if (p < out.length) out[p++] = (n >> 8) & 255; if (p < out.length) out[p++] = n & 255; } return out; };
const bufOf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
const davUrl = (cfg, path) => 'https://webdav.cloud.mail.ru/' + String(cfg.basa_dir || 'BasaProject').replace(/^\/+|\/+$/g, '') + '/' + path;
const davHead = (cfg, pass, path) => ({ Authorization: 'Basic ' + b64(cfg.sync_user + ':' + pass), 'User-Agent': 'ProjectManager-Android/' + VERSION });

function Sw({ on, set, label, color }) {
  const col = color || C.cyan;
  return (
    <TouchableOpacity activeOpacity={0.8} style={s.sw} onPress={() => set(!on)}>
      <View style={[s.swTrack, on && { backgroundColor: col, borderColor: col }]}>
        <View style={[s.swKnob, on && { left: 17, backgroundColor: '#04222a' }]} />
      </View>
      <Text style={[s.swLabel, on && { color: C.ink }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}
function Slider({ value, min = 0, max = 100, step = 1, onChange, color, width = 116 }) {
  const [w, setW] = useState(width);
  const col = color || C.cyan;
  const apply = (x) => { const r = Math.max(0, Math.min(1, x / Math.max(1, w))); let v = min + r * (max - min); v = Math.round(v / step) * step; onChange(Math.max(min, Math.min(max, v))); };
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <View style={{ width, height: 30, justifyContent: 'center' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => apply(e.nativeEvent.locationX)} onResponderMove={(e) => apply(e.nativeEvent.locationX)}>
      <View style={s.slTrack}><View style={{ width: pct + '%', height: 6, borderRadius: 3, backgroundColor: col }} /></View>
      <View style={[s.slThumb, { left: Math.max(0, Math.min(w - 18, (pct / 100) * w - 9)), borderColor: col }]} />
    </View>
  );
}
function Btn({ title, onPress, kind, small, disabled, flex }) {
  const bg = kind === 'primary' ? C.blue : kind === 'cyan' ? C.cyan : kind === 'green' ? C.green : kind === 'danger' ? 'rgba(255,77,94,.16)' : C.surf2;
  const fg = kind === 'cyan' || kind === 'green' ? '#04222a' : kind === 'danger' ? '#ffb3ba' : kind === 'primary' ? '#fff' : C.ink2;
  return (
    <TouchableOpacity activeOpacity={0.85} disabled={disabled} onPress={onPress}
      style={[s.btn, small && s.btnSm, { backgroundColor: bg, borderColor: kind === 'danger' ? 'rgba(255,77,94,.5)' : C.line2 }, flex && { flex: 1 }, disabled && { opacity: 0.45 }]}>
      <Text style={[s.btnTx, small && { fontSize: 11.5 }, { color: fg }]} numberOfLines={1}>{title}</Text>
    </TouchableOpacity>
  );
}
function Chip({ title, on, onPress, color }) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={[s.chip, on && { backgroundColor: (color || C.blue) + '33', borderColor: color || C.blue }]}>
      <Text style={[s.chipTx, on && { color: C.ink }]}>{title}</Text>
    </TouchableOpacity>
  );
}
function Rail({ m, color }) {
  if (!m.vh || !m.ch || m.ch <= m.vh + 4) return null;
  const th = Math.max(30, (m.vh / m.ch) * m.vh);
  const top = Math.min(m.vh - th, (m.off / Math.max(1, m.ch - m.vh)) * (m.vh - th));
  return (
    <View pointerEvents="none" style={s.rail}>
      <View style={[s.railThumb, { top, height: th, backgroundColor: color || C.cyan }]} />
    </View>
  );
}
function Field({ label, children }) { return <View style={{ marginBottom: 10 }}><Text style={s.fLabel}>{label}</Text>{children}</View>; }
function Card({ title, right, children }) {
  return (
    <View style={s.card}>
      {!!title && <View style={s.cardH}><View style={s.cardBar} /><Text style={s.cardT}>{title}</Text><View style={{ flex: 1 }} />{right}</View>}
      {children}
    </View>
  );
}
function Tag({ text, tone }) {
  const map = { crit: [C.red, 'rgba(255,77,94,.14)'], done: [C.green, 'rgba(47,208,122,.14)'], warn: [C.amber, 'rgba(247,179,43,.14)'], info: [C.blue, 'rgba(47,125,255,.14)'], cyan: [C.cyan, 'rgba(34,211,238,.14)'], violet: [C.violet, 'rgba(167,139,250,.14)'] };
  const [fg, bg] = map[tone] || [C.ink2, C.surf2];
  return <View style={[s.tag, { borderColor: fg + '80', backgroundColor: bg }]}><Text style={[s.tagTx, { color: fg }]}>{text}</Text></View>;
}

export default function App() {
  const [api, setApi] = useState(null);
  const apiRef = useRef(null);
  const devRef = useRef('Android');
  const basaDb = useRef(null);
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [cfg, setCfg] = useState({ basa_dir: 'BasaProject', sync_user: '', device_name: '', sync_interval: '15', sync_mode: 'off', sync_root: 'ProjectManager' });
  const [secret, setSecret] = useState('');
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('plan');
  const [boot, setBoot] = useState('Запуск ядра…');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [toasts, setToasts] = useState([]);
  const [pick, setPick] = useState(false);
  const [pickQ, setPickQ] = useState('');
  const [pickM, setPickM] = useState({ off: 0, ch: 0, vh: 0 });
  const [treeM, setTreeM] = useState({ off: 0, ch: 0, vh: 0 });
  const [collapsed, setCollapsed] = useState(new Set());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('tree');
  const [bulk, setBulk] = useState(new Set());
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [calc, setCalc] = useState({ preds: true, notBefore: true, dur: null });
  const [view, setView] = useState({ people: 100, mode: 'level', dayW: 12, rowH: 26, grid: true, labels: true, ghost: true, critOnly: false, showDone: true, accent: C.blue });
  const [views, setViews] = useState([]);
  const [viewName, setViewName] = useState('');
  const [resps, setResps] = useState([]);
  const [respForm, setRespForm] = useState({ id: null, name: '', position: '', email: '', phone: '' });
  const [respQ, setRespQ] = useState('');
  const [fields, setFields] = useState([]);
  const [nf, setNf] = useState({ key: '', label: '', type: 'text', options: '', width: 120 });
  const [taskForm, setTaskForm] = useState(null);
  const [linkForm, setLinkForm] = useState(null);
  const [upd, setUpd] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [showOver, setShowOver] = useState(false);
  const timers = useRef([]);
  const H = Dimensions.get('window').height;

  const toast = (t) => { const id = Math.random().toString(36).slice(2); setToasts((x) => [...x, { id, ...t }]);
    timers.current.push(setTimeout(() => setToasts((x) => x.filter((i) => i.id !== id)), t.action ? 8000 : 4200)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message || String(e)); } finally { setBusy(false); } };
  const call = (m, a) => apiRef.current(m, a);

  const basaDriver = () => {
    if (!basaDb.current) throw new Error('База не загружена — нажмите «Обновить из облака»');
    const db = basaDb.current;
    return { async all(sql, p) { return db.getAllAsync(sql, p || []); }, async run(sql, p) { return db.runAsync(sql, p || []); }, async exec(sql) { return db.execAsync(sql); } };
  };
  const loadResps = async () => { try { setResps(await call('basa.resp.list')); } catch (e) { /* справочник появится после загрузки базы */ } };
  const reload = async (id) => { const p = id || pid; if (p) setData(await call('basa.project', { id: p })); };

  const openProject = async (id) => {
    setPid(id); setSel(null); setEdit(null); setBulk(new Set()); setPick(false);
    try { await SecureStore.setItemAsync('pm_last_project', String(id)); } catch (e) {}
    setData(await call('basa.project', { id }));
  };

  const pull = async (st, pass) => {
    const r = await fetch(davUrl(st, 'projects.db.gz'), { headers: davHead(st, pass) });
    if (!r.ok) throw new Error('Облако: HTTP ' + r.status + (r.status === 401 ? ' — нужен пароль внешнего приложения' : ''));
    const etag = (r.headers.get('etag') || '').replace(/"/g, '');
    const gz = new Uint8Array(await r.arrayBuffer());
    const raw = pako.ungzip(gz);
    const dir = FileSystem.documentDirectory;
    if (dirty && basaDb.current) { try { await FileSystem.copyAsync({ from: dir + 'basa_projects.db', to: dir + 'basa_local_backup.db' }); } catch (e) {} }
    if (basaDb.current) { try { await basaDb.current.closeAsync(); } catch (e) {} basaDb.current = null; }
    await FileSystem.writeAsStringAsync(dir + 'basa_projects.db', b64encBytes(raw), { encoding: FileSystem.EncodingType.Base64 });
    basaDb.current = await SQLite.openDatabaseAsync('basa_projects.db', { useNewConnection: true }, dir);
    try { await SecureStore.setItemAsync('pm_etag', etag); } catch (e) {}
    setDirty(false);
    return basa.listProjects(basaDriver());
  };
  const push = async (st, pass) => {
    if (!basaDb.current) throw new Error('Нет локальной базы для отправки');
    const dir = FileSystem.documentDirectory;
    const b64str = await FileSystem.readAsStringAsync(dir + 'basa_projects.db', { encoding: FileSystem.EncodingType.Base64 });
    const gz = pako.gzip(b64decBytes(b64str), { level: 6 });
    let etag = ''; try { etag = (await SecureStore.getItemAsync('pm_etag')) || ''; } catch (e) {}
    const headers = Object.assign(davHead(st, pass), { 'Content-Type': 'application/octet-stream' });
    if (etag) headers['If-Match'] = '"' + etag + '"';
    const r = await fetch(davUrl(st, 'projects.db.gz'), { method: 'PUT', headers, body: bufOf(gz) });
    if (r.status === 412) throw new Error('Облако изменилось с прошлой загрузки. Сначала «Обновить из облака», затем повторите правки.');
    if (![200, 201, 204].includes(r.status)) throw new Error('Отправка: HTTP ' + r.status);
    try { await SecureStore.setItemAsync('pm_etag', (r.headers.get('etag') || '').replace(/"/g, '')); } catch (e) {}
    setDirty(false);
  };

  useEffect(() => {
    (async () => {
      try {
        setBoot('Открываю локальную базу…');
        const db = await SQLite.openDatabaseAsync('projects.db');
        await db.execAsync('PRAGMA journal_mode = WAL;');
        const driver = { async exec(sql) { await db.execAsync(sql); }, async all(sql, p) { return db.getAllAsync(sql, p || []); }, async run(sql, p) { await db.runAsync(sql, p || []); } };
        await repo.init(driver);
        const a = createApi({
          driver, platform: 'android', version: VERSION,
          getSecret: () => SecureStore.getItemAsync('pm_secret').then((v) => v || ''),
          setSecret: (v) => (v ? SecureStore.setItemAsync('pm_secret', v) : SecureStore.deleteItemAsync('pm_secret')),
          makeStorage: async (st, sec) => createWebDAV({ user: st.sync_user, pass: sec, root: st.sync_root || 'ProjectManager' }),
          basaRefresh: async () => {
            const st = await a('settings.get'); const sec = (await SecureStore.getItemAsync('pm_secret')) || '';
            if (!st.sync_user || !sec) throw new Error('Заполните логин и пароль внешнего приложения в «Настройках»');
            const list = await pull(st, sec);
            return { projects: list, size: 0, fetched: new Date().toISOString() };
          },
          basaProject: async (id) => basa.readProject(basaDriver(), id),
          basaWrite: async (kind, args) => {
            const drv = basaDriver(); const p = Number(String(args.project).replace(/^basa/, ''));
            const r = kind === 'update' ? await basaWrite.updateWork(drv, p, Number(args.number), args.patch || {}, devRef.current)
              : await basaWrite.deleteWork(drv, p, Number(args.number), devRef.current);
            setDirty(true); return r;
          },
          basaExtra: async (m, args) => { const r = await basaExtra.dispatch(basaDriver(), m, args || {}, devRef.current); setDirty(true); return r; },
          basaFields: async (kind, args) => { const drv = basaDriver();
            const r = kind === 'list' ? await basaFields.list(drv) : kind === 'add' ? await basaFields.add(drv, args || {}, devRef.current) : await basaFields.hide(drv, args.id);
            if (kind !== 'list') setDirty(true); return r; },
          updateInstall: async (info) => { const asset = updater.pickAsset(info.assets || [], 'android');
            if (!asset) throw new Error('В релизе нет APK'); await Linking.openURL(asset.url); return { message: 'Открыта ссылка на APK — установите поверх приложения' }; }
        });
        apiRef.current = a; setApi(() => a);
        setMeta(await a('meta'));
        const st = await a('settings.get'); setCfg(st); devRef.current = st.device_name || 'Android';
        try { const raw = await SecureStore.getItemAsync('pm_views'); if (raw) setViews(JSON.parse(raw)); } catch (e) {}
        if (!st.sync_user || !st.has_secret) {
          setTab('settings'); setBoot(''); setMsg('Введите логин и пароль внешнего приложения, затем «Сохранить и подключить».');
          return;
        }
        setBoot('Загружаю проекты из Облака Mail…');
        const l = await a('basa.refresh');
        setProjects(l.projects);
        if (!l.projects.length) { setBoot(''); setMsg('База загружена, но проектов в ней нет.'); return; }
        let last = ''; try { last = (await SecureStore.getItemAsync('pm_last_project')) || ''; } catch (e) {}
        const id = l.projects.some((p) => String(p.id) === String(last)) ? last : l.projects[0].id;
        setPid(id);
        setBoot('Строю план проекта…');
        setData(await a('basa.project', { id }));
        await loadResps();
        setBoot('');
        setMsg('Проектов загружено: ' + l.projects.length);
      } catch (e) {
        setBoot(''); setErr('Запуск: ' + (e.message || String(e))); setTab('settings');
      }
    })();
  }, []);

  const plan = data && data.plan, ds = data && data.dataset;
  const merged = useMemo(() => {
    if (!ds) return [];
    const byId = new Map((plan ? plan.tasks : []).map((t) => [t.id, t]));
    return ds.tasks.map((t) => { const p = byId.get(t.id) || {}; const o = Object.assign({}, t); PLAN_KEYS.forEach((k) => { if (p[k] !== undefined) o[k] = p[k]; }); return o; });
  }, [ds, plan]);
  const allLinks = useMemo(() => {
    if (!ds) return [];
    const byId = new Map(merged.map((t) => [t.id, t]));
    return ((ds.links_all || ds.deps) || []).map((l) => { const w = byId.get(l.succ_id), d = byId.get(l.pred_id);
      return Object.assign({}, l, { raw_id: l.raw_id != null ? l.raw_id : Number(String(l.id).replace(/^ln/, '')),
        work_name: l.work_name || (w ? w.name : '—'), dep_name: l.dep_name || (d ? d.name : '—'), work_number: w ? w.number : '', dep_number: d ? d.number : '' }); });
  }, [ds, merged]);
  const activeLinks = allLinks.filter((l) => l.type !== 'NONE');
  const pass = (t) => {
    if (!view.showDone && (t.progress || 0) >= 100) return false;
    if (view.critOnly && !t.critical) return false;
    if (filter === 'crit' && !t.critical) return false;
    if (filter === 'work' && !((t.progress || 0) > 0 && (t.progress || 0) < 100)) return false;
    if (filter === 'done' && (t.progress || 0) < 100) return false;
    if (filter === 'zero' && (t.progress || 0) > 0) return false;
    if (query) { const q = query.toLowerCase(); if (![t.name, t.responsible, t.work_type, t.subproject].some((v) => String(v || '').toLowerCase().includes(q))) return false; }
    return true;
  };
  const treeData = useMemo(() => {
    if (!ds) return { rows: [], hidden: 0 };
    const roots = tree.build(merged, { group: false });
    const flat = tree.flatten(roots, collapsed, '');
    let base;
    if (sort === 'tree') base = flat.slice();
    else {
      const arr = merged.slice();
      const cmp = { start: (a, b) => String(datesOf(a, view.mode).s || '9').localeCompare(String(datesOf(b, view.mode).s || '9')),
        slack: (a, b) => (a.slack == null ? 9999 : a.slack) - (b.slack == null ? 9999 : b.slack),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0),
        name: (a, b) => clean(a.name).localeCompare(clean(b.name), 'ru') }[sort];
      arr.sort(cmp); base = arr.map((n) => ({ node: n, depth: 0, kids: false, open: false }));
    }
    const shown = base.filter((r) => r.kids || pass(r.node));
    const seen = new Set(shown.filter((r) => !r.kids).map((r) => r.node.id));
    const rescued = [];
    merged.forEach((n) => { if (!seen.has(n.id)) { seen.add(n.id); rescued.push({ node: Object.assign({}, n, { children: [], agg: { kids: 0, count: 1, progress: n.progress || 0 } }), depth: 0, kids: false, open: false, rescued: true }); } });
    const all = shown.concat(rescued); const dedup = []; const ids = new Set();
    all.forEach((r) => { if (!ids.has(r.node.id)) { ids.add(r.node.id); dedup.push(r); } });
    return { rows: dedup, hidden: Math.max(0, merged.length - dedup.filter((r) => !r.kids).length) };
  }, [ds, merged, collapsed, query, filter, sort, view.showDone, view.critOnly, view.mode]);
  const rows = treeData.rows;
  const selNode = useMemo(() => merged.find((t) => t.id === sel) || null, [merged, sel]);
  const byNumber = (n) => merged.find((t) => String(t.number) === String(n));
  const parentOf = (t) => (t && t.parent_id ? merged.find((x) => x.id === t.parent_id) || null : null);
  const descendants = (id) => { const out = new Set(); const walk = (x) => merged.filter((t) => t.parent_id === x).forEach((c) => { if (!out.has(c.id)) { out.add(c.id); walk(c.id); } }); walk(id); return out; };
  const ancestorsOf = (id) => { const out = []; let cur = merged.find((t) => t.id === id); let g = 0; while (cur && cur.parent_id && g++ < 60) { out.push(cur.parent_id); cur = merged.find((t) => t.id === cur.parent_id); } return out; };
  const expandPath = (id) => setCollapsed((c) => { const n = new Set(c); ancestorsOf(id).forEach((a) => n.delete(a)); return n; });
  const toggle = (id) => { const c = new Set(collapsed); c.has(id) ? c.delete(id) : c.add(id); setCollapsed(c); };
  const showEverything = () => { setFilter('all'); setQuery(''); setSort('tree'); setCollapsed(new Set()); setBulk(new Set());
    setView((v) => ({ ...v, showDone: true, critOnly: false })); toast({ text: 'Показаны все задачи: ' + (ds ? ds.tasks.length : 0), tone: 'ok' }); };
  const uniq = (k) => Array.from(new Set(merged.map((t) => t[k]).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'ru'));
  const respNames = Array.from(new Set([...resps.map((r) => r.name), ...merged.map((t) => t.responsible).filter(Boolean)])).sort();
  const noPeople = view.people === 0;
  const setPeople = (v) => { const p = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); setView((x) => ({ ...x, people: p, mode: p === 0 ? 'cpm' : (x.mode === 'plan' ? 'plan' : 'level') })); };
  const stats = useMemo(() => { const t = (plan && plan.tasks) || []; const done = t.filter((x) => (x.progress || 0) >= 100).length;
    return { total: t.length, done, avg: t.length ? Math.round(t.reduce((a, b) => a + (b.progress || 0), 0) / t.length) : 0, crit: ((plan && plan.critical_path) || []).length, conflicts: ((plan && plan.conflicts) || []).length }; }, [plan]);
  const overload = useMemo(() => {
    if (!plan) return [];
    const per = new Map();
    (plan.conflicts || []).forEach((c) => { const k = c.name || c.resource || '—';
      const cur = per.get(k) || { name: k, days: 0, max: 0, capacity: c.capacity || 1, first: c.date, last: c.date };
      cur.days++; cur.max = Math.max(cur.max, Number(c.units) || 0);
      if (c.date && (!cur.first || c.date < cur.first)) cur.first = c.date;
      if (c.date && (!cur.last || c.date > cur.last)) cur.last = c.date; per.set(k, cur); });
    return Array.from(per.values()).sort((a, b) => b.days - a.days);
  }, [plan]);
  const breakdown = useMemo(() => {
    if (!selNode || !plan) return null;
    const dur = Number(calc.dur != null ? calc.dur : (selNode.duration_days || 1)) || 1;
    const planStart = selNode.start_plan || plan.start_date;
    const factor = view.people / 100;
    const preds = activeLinks.filter((l) => l.succ_id === selNode.id).map((l) => {
      const p = merged.find((t) => t.id === l.pred_id); const pd = datesOf(p, factor > 0 ? 'level' : 'cpm');
      let limit = null, rule = '';
      if (p && pd.s && pd.e) {
        if (l.type === 'FS') { limit = addW(pd.e, (l.lag || 0) + 1); rule = 'финиш ' + ru(pd.e) + ' + ' + (l.lag || 0) + ' + 1 раб. день'; }
        else if (l.type === 'SS') { limit = addW(pd.s, l.lag || 0); rule = 'старт ' + ru(pd.s) + ' + ' + (l.lag || 0) + ' дн.'; }
        else if (l.type === 'FF') { limit = addW(pd.e, (l.lag || 0) - dur); rule = 'финиш ' + ru(pd.e) + ' + ' + (l.lag || 0) + ' − ' + dur; }
        else if (l.type === 'SF') { limit = addW(pd.s, (l.lag || 0) - dur); rule = 'старт ' + ru(pd.s) + ' + ' + (l.lag || 0) + ' − ' + dur; }
      }
      return { l, p, limit, rule };
    });
    const cands = [];
    if (calc.notBefore && planStart) cands.push({ v: planStart, why: 'плановое начало' });
    if (calc.preds) preds.forEach((x) => { if (x.limit) cands.push({ v: x.limit, why: 'после «' + clean(x.p ? x.p.name : x.l.dep_name) + '»' }); });
    if (!cands.length && plan.start_date) cands.push({ v: plan.start_date, why: 'старт проекта' });
    let esBase = null, driver = null;
    cands.forEach((c) => { if (!esBase || t0(c.v) > t0(esBase)) { esBase = c.v; driver = c; } });
    const levFull = (selNode.level_start && selNode.es) ? Math.max(0, diffW(selNode.es, selNode.level_start)) : 0;
    const levApplied = Math.round(levFull * factor);
    const esFinal = esBase ? addW(esBase, levApplied) : null;
    return { dur, planStart, preds, esBase, driver, levFull, levApplied, efBase: esBase ? addW(esBase, dur) : null, esFinal, efFinal: esFinal ? addW(esFinal, dur) : null };
  }, [selNode, plan, merged, activeLinks, calc, view.people]);

  const persist = async () => { const p = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) p.secret = secret; await call('settings.set', p); const st = await call('settings.get'); setCfg(st); devRef.current = st.device_name || 'Android'; };
  const refresh = () => run(async () => {
    await persist(); setBoot('Загружаю проекты из облака…');
    const r = await call('basa.refresh'); setProjects(r.projects);
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); await reload(id); await loadResps(); }
    setBoot(''); toast({ text: 'Проектов загружено: ' + r.projects.length, tone: 'ok' });
  });
  const doSync = () => run(async () => {
    await persist();
    const st = await call('settings.get'); const sec = (await SecureStore.getItemAsync('pm_secret')) || '';
    if (!st.sync_user || !sec) throw new Error('Заполните подключение в «Настройках»');
    if (dirty) { setBoot('Отправляю правки в облако…'); await push(st, sec); toast({ text: 'Правки отправлены в облако', tone: 'ok' }); }
    setBoot('Забираю свежую базу…');
    const list = await pull(st, sec); setProjects(list);
    const id = pid || (list[0] && list[0].id);
    if (id) { setPid(id); await reload(id); await loadResps(); }
    setBoot(''); setMsg('Синхронизировано · проектов: ' + list.length);
  });
  const saveWork = () => run(async () => {
    const num = edit.number, patch = edit.patch;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => String(t.number) === String(num) ? Object.assign({}, t, patch) : t) }) }));
    setEdit(null);
    await call('basa.update', { project: pid, number: num, patch });
    await reload(); await loadResps(); toast({ text: 'Задача сохранена локально. Нажмите «Синхронизировать».', tone: 'ok' });
  });
  const delWork = () => {
    const node = selNode, snapshot = data;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.filter((t) => t.id !== node.id) }) }));
    setSel(null); setEdit(null);
    const h = setTimeout(async () => { try { await call('basa.delete', { project: pid, number: node.number }); await reload(); } catch (e) { setData(snapshot); setErr(e.message); } }, 7000);
    timers.current.push(h);
    toast({ text: 'Удалено: ' + clean(node.name), tone: 'warn', action: { label: 'Вернуть', fn: () => { clearTimeout(h); setData(snapshot); toast({ text: 'Удаление отменено', tone: 'ok' }); } } });
  };
  const bulkDone = () => run(async () => {
    const ids = [...bulk]; if (!ids.length) return;
    setData((d) => Object.assign({}, d, { dataset: Object.assign({}, d.dataset, { tasks: d.dataset.tasks.map((t) => ids.includes(t.id) ? Object.assign({}, t, { progress: 100, status: 'Выполнено' }) : t) }) }));
    setBulk(new Set());
    for (const id of ids) { const t = ds.tasks.find((x) => x.id === id); if (t) await call('basa.update', { project: pid, number: t.number, patch: { progress: 100, status: 'Выполнено' } }); }
    await reload(); toast({ text: 'Отмечено выполненных: ' + ids.length, tone: 'ok' });
  });
  const reparent = (srcId, targetId) => run(async () => {
    const src = merged.find((t) => t.id === srcId); const target = targetId ? merged.find((t) => t.id === targetId) : null;
    if (target && (target.id === src.id || descendants(src.id).has(target.id))) throw new Error('Нельзя вложить задачу в её же потомка');
    const prev = parentOf(src); const prevNum = prev ? prev.number : '';
    await call('basa.parent', { project: pid, number: src.number, parent: target ? target.number : '' });
    await reload(); expandPath(src.id);
    toast({ text: target ? 'Перенесено в «' + clean(target.name) + '»' : 'Сделана корневой', tone: 'ok',
      action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.parent', { project: pid, number: src.number, parent: prevNum }); await reload(); }) } });
  });
  const createTask = () => run(async () => {
    const f = taskForm; if (!String(f.name || '').trim()) throw new Error('Укажите наименование задачи');
    const parent = f.parent ? byNumber(f.parent) : null;
    const r = await call('basa.create', { project: pid, data: { name: f.name.trim(), work_type: f.work_type, subproject: f.subproject, responsible: f.responsible,
      parent_id: parent ? Number(String(parent.id).replace(/^pf/, '')) : 0, start_plan: f.start_plan, duration_qty: Number(f.duration_qty) || 1, duration_unit: f.duration_unit,
      status: f.status, progress: 0, depends_on: f.depends_on ? Number(f.depends_on) : 0, link_type: f.link_type, lag: Number(f.lag) || 0 } });
    setTaskForm(null); const fresh = await call('basa.project', { id: pid }); setData(fresh); await loadResps();
    const t = fresh.dataset.tasks.find((x) => String(x.number) === String(r.number)); if (t) { setSel(t.id); expandPath(t.id); }
    toast({ text: 'Задача №' + r.number + ' создана', tone: 'ok' });
  });
  const addLink = () => run(async () => {
    const f = linkForm; if (!f.number || !f.depends) throw new Error('Выберите обе задачи');
    if (String(f.number) === String(f.depends)) throw new Error('Задача не может зависеть от самой себя');
    await call('basa.link.add', { project: pid, number: Number(f.number), depends: Number(f.depends), type: f.type, lag: Number(f.lag) || 0 });
    setLinkForm(null); await reload(); toast({ text: 'Связь добавлена: ' + f.type, tone: 'ok' });
  });
  const delLink = (l) => run(async () => { await call('basa.link.del', { id: l.raw_id }); await reload();
    toast({ text: 'Связь удалена', tone: 'warn', action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.link.add', { project: pid, number: l.work_number, depends: l.dep_number, type: l.type, lag: l.lag }); await reload(); }) } }); });
  const saveResp = () => run(async () => {
    const f = respForm; if (!String(f.name || '').trim()) throw new Error('Укажите ФИО');
    if (f.id) await call('basa.resp.update', { id: f.id, patch: { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone } });
    else await call('basa.resp.add', { name: f.name.trim(), position: f.position, email: f.email, phone: f.phone });
    setRespForm({ id: null, name: '', position: '', email: '', phone: '' }); await loadResps(); await reload(); toast({ text: 'Справочник обновлён', tone: 'ok' });
  });
  const delResp = (r) => run(async () => { const res = await call('basa.resp.del', { id: r.id }); await loadResps();
    toast({ text: 'Удалён: ' + r.name, tone: 'warn', action: { label: 'Вернуть', fn: () => run(async () => { await call('basa.resp.add', (res && res.row) || r); await loadResps(); }) } }); });
  const importResp = () => run(async () => { const r = await call('basa.resp.import'); await loadResps(); toast({ text: r.added ? 'Импортировано: ' + r.added : 'Все исполнители уже в справочнике', tone: 'ok' }); });
  const loadFields = () => run(async () => setFields(await call('basa.fields')));
  const addField = () => run(async () => { await call('basa.field.add', nf); setNf({ key: '', label: '', type: 'text', options: '', width: 120 }); await loadFields(); await reload(); toast({ text: 'Поле создано', tone: 'ok' }); });
  const hideField = (id) => run(async () => { await call('basa.field.hide', { id }); await loadFields(); toast({ text: 'Поле скрыто', tone: 'warn' }); });
  const saveView = () => run(async () => {
    const name = (viewName || '').trim() || ('Вид ' + (views.length + 1));
    const next = [...views.filter((v) => v.name !== name), { name, filter, sort, query, view, collapsed: [...collapsed] }];
    setViews(next); setViewName(''); await SecureStore.setItemAsync('pm_views', JSON.stringify(next)); toast({ text: 'Вид «' + name + '» сохранён', tone: 'ok' });
  });
  const applyView = (v) => { setFilter(v.filter); setSort(v.sort); setQuery(v.query || ''); setView(v.view); setCollapsed(new Set(v.collapsed || [])); toast({ text: 'Вид «' + v.name + '» применён' }); };
  const delView = (name) => run(async () => { const next = views.filter((v) => v.name !== name); setViews(next); await SecureStore.setItemAsync('pm_views', JSON.stringify(next)); });
  const exportCsv = async () => {
    if (!ds) return;
    const head = '№;Задача;Ответственный;План начало;План конец;Расчёт начало;Расчёт конец;Дни;Готовность;Резерв';
    const body = rows.filter((r) => !r.kids).map(({ node: t }) => { const d = datesOf(t, view.mode);
      return [t.number, clean(t.name), t.responsible || '', ru(t.start_plan), ru(t.end_plan), ru(d.s), ru(d.e), t.duration_days || '', t.progress || 0, t.slack == null ? '' : t.slack].join(';'); });
    await Share.share({ message: [head].concat(body).join('\n'), title: 'Задачи проекта' });
  };
  const resetView = () => { setView({ people: 100, mode: 'level', dayW: 12, rowH: 26, grid: true, labels: true, ghost: true, critOnly: false, showDone: true, accent: C.blue });
    setFilter('all'); setSort('tree'); setQuery(''); setCollapsed(new Set()); toast({ text: 'Вид сброшен' }); };
  const A = view.accent;
  const current = projects.find((p) => String(p.id) === String(pid));
  const shownProjects = projects.filter((p) => !pickQ || String(p.name).toLowerCase().includes(pickQ.toLowerCase()));

  const gantt = useMemo(() => {
    if (!plan) return null;
    const items = rows.filter((r) => !r.kids).map((r) => ({ r, d: datesOf(r.node, view.mode), p: datesOf(r.node, 'plan') })).filter((x) => x.d.s && x.d.e);
    if (!items.length) return null;
    const all = items.flatMap((x) => [t0(x.d.s), t0(x.d.e)]).filter((v) => !isNaN(v));
    const min = Math.min(...all), max = Math.max(...all, t0(plan.deadline));
    const days = Math.max(1, Math.round((max - min) / D) + 1);
    return { items, min, max, days, width: 132 + days * view.dayW + 20 };
  }, [rows, plan, view.mode, view.dayW]);

  if (!api || boot) {
    return (
      <SafeAreaView style={s.wrap}>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <View style={s.bootWrap}>
          <View style={[s.mark, { width: 62, height: 62, borderRadius: 18 }]}><View style={s.markIn} /></View>
          <Text style={s.bootTitle}>PROJECT<Text style={{ color: C.cyan }}>MANAGER</Text></Text>
          <Text style={s.bootSub}>производственное планирование · v{VERSION}</Text>
          <ActivityIndicator color={C.cyan} style={{ marginTop: 22 }} />
          <Text style={s.bootStep}>{boot || 'Запуск…'}</Text>
          {!!err && <Text style={s.bootErr}>{err}</Text>}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.wrap}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <View style={s.hdr}>
        <View style={s.mark}><View style={s.markIn} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.brand}>PROJECT<Text style={{ color: C.cyan }}>MANAGER</Text></Text>
          <Text style={s.brandSub}>v{VERSION} · {ds ? ds.tasks.length + ' задач' : 'база не загружена'}</Text>
        </View>
        <TouchableOpacity style={[s.cloudChip, { borderColor: cfg.sync_user && cfg.has_secret ? C.green : C.red }]} onPress={() => setTab('settings')}>
          <Text style={{ color: cfg.sync_user && cfg.has_secret ? C.green : C.red, fontSize: 11, fontWeight: '700' }}>
            {cfg.sync_user && cfg.has_secret ? '☁ ' + cfg.basa_dir : '☁ нет связи'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.syncBtn, { backgroundColor: A }]} onPress={doSync} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.syncTx}>Синхронизировать</Text>}
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={s.projBtn} onPress={() => { setPick(true); setPickQ(''); }}>
        <View style={{ flex: 1 }}>
          <Text style={s.projLabel}>ПРОЕКТ · {projects.length}</Text>
          <Text style={s.projName} numberOfLines={1}>{current ? current.name : 'Выберите проект'}</Text>
        </View>
        {dirty && <Tag text="правки не отправлены" tone="warn" />}
        <Text style={{ color: C.cyan, fontSize: 16, marginLeft: 8 }}>▾</Text>
      </TouchableOpacity>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.railBar} contentContainerStyle={{ paddingHorizontal: 10, gap: 8, alignItems: 'center' }}>
        <View style={[s.tool, noPeople && { borderColor: C.amber, backgroundColor: 'rgba(247,179,43,.12)' }]}>
          <Sw amber on={noPeople} set={(v) => setPeople(v ? 0 : 100)} label="Без людей" color={C.amber} />
        </View>
        <View style={s.tool}><Text style={s.toolL}>ЛЮДИ</Text><Slider value={view.people} step={5} onChange={setPeople} color={noPeople ? C.green : C.amber} width={104} /><Text style={[s.toolV, { color: noPeople ? C.green : C.amber }]}>{view.people}%</Text></View>
        <View style={s.tool}><Text style={s.toolL}>ДАТЫ</Text>
          {[['level', 'люди'], ['cpm', 'CPM'], ['plan', 'план']].map(([k, t]) => <Chip key={k} title={t} on={view.mode === k} color={A} onPress={() => setView({ ...view, mode: k })} />)}</View>
        <View style={s.tool}><Text style={s.toolL}>МАСШТАБ</Text><Slider value={view.dayW} min={6} max={34} onChange={(v) => setView({ ...view, dayW: v })} color={C.cyan} width={92} /><Text style={s.toolV}>{view.dayW}</Text></View>
        <View style={s.tool}><Text style={s.toolL}>СТРОКИ</Text><Slider value={view.rowH} min={18} max={44} onChange={(v) => setView({ ...view, rowH: v })} color={C.violet} width={92} /><Text style={s.toolV}>{view.rowH}</Text></View>
        <View style={s.tool}><Sw on={view.grid} set={(v) => setView({ ...view, grid: v })} label="Сетка" color={A} /></View>
        <View style={s.tool}><Sw on={view.labels} set={(v) => setView({ ...view, labels: v })} label="Подписи" color={A} /></View>
        <View style={s.tool}><Sw on={view.ghost} set={(v) => setView({ ...view, ghost: v })} label="План-фон" color={A} /></View>
        <View style={s.tool}><Sw on={view.critOnly} set={(v) => setView({ ...view, critOnly: v })} label="Критич." color={C.red} /></View>
        <View style={s.tool}><Sw on={view.showDone} set={(v) => setView({ ...view, showDone: v })} label="Готовые" color={C.green} /></View>
        <View style={s.tool}><Text style={s.toolL}>АКЦЕНТ</Text>{THEMES.map((c) => (
          <TouchableOpacity key={c} onPress={() => setView({ ...view, accent: c })} style={[s.swatch, { backgroundColor: c }, view.accent === c && { borderColor: '#fff', borderWidth: 2 }]} />))}</View>
        <Btn small title="Сброс" onPress={resetView} />
        <Btn small kind="cyan" title="Экспорт" onPress={exportCsv} />
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabs} contentContainerStyle={{ paddingHorizontal: 10, gap: 6 }}>
        {[['plan', 'План'], ['tree', 'Дерево'], ['people', 'Люди'], ['links', 'Связи'], ['fields', 'Поля'], ['settings', 'Настройки']].map(([k, t]) => (
          <TouchableOpacity key={k} onPress={() => { setTab(k); if (k === 'fields' && !fields.length) loadFields(); if (k === 'people') loadResps(); }}
            style={[s.tab, tab === k && { backgroundColor: A }]}>
            <Text style={[s.tabTx, tab === k && { color: '#fff' }]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {!!err && <View style={[s.ribbon, { borderColor: C.red, backgroundColor: 'rgba(255,77,94,.12)' }]}><Text style={[s.ribbonTx, { color: '#ffd0d5' }]}>{err}</Text><TouchableOpacity onPress={() => setErr('')}><Text style={s.x}>×</Text></TouchableOpacity></View>}
      {!!msg && <View style={[s.ribbon, { borderColor: C.green, backgroundColor: 'rgba(47,208,122,.12)' }]}><Text style={[s.ribbonTx, { color: '#c9f7de' }]}>{msg}</Text><TouchableOpacity onPress={() => setMsg('')}><Text style={s.x}>×</Text></TouchableOpacity></View>}
      {noPeople && <View style={[s.ribbon, { borderColor: C.amber, backgroundColor: 'rgba(247,179,43,.12)' }]}><Text style={[s.ribbonTx, { color: '#ffe6b8' }]}>Люди не учитываются: даты только по плану и связям</Text><TouchableOpacity onPress={() => setPeople(100)}><Text style={[s.x, { fontSize: 11, color: C.amber }]}>вернуть</Text></TouchableOpacity></View>}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {tab === 'plan' && (plan ? (
          <>
            <View style={s.kpis}>
              <View style={[s.kpi, { borderLeftColor: A }]}><Text style={s.kpiL}>{noPeople ? 'ФИНИШ БЕЗ ЛЮДЕЙ' : 'ФИНИШ С ЛЮДЬМИ'}</Text><Text style={s.kpiV}>{ru(noPeople ? plan.finish_cpm : plan.finish_leveled)}</Text><Text style={s.kpiS}>CPM {ru(plan.finish_cpm)}</Text></View>
              <View style={[s.kpi, { borderLeftColor: plan.deficit_days > 0 ? C.red : C.green }]}><Text style={s.kpiL}>СРОК</Text><Text style={s.kpiV}>{ru(plan.deadline)}</Text><Text style={[s.kpiS, { color: plan.deficit_days > 0 ? '#ffb3ba' : '#a9f0cb' }]}>{plan.deficit_days > 0 ? 'опоздание ' + plan.deficit_days + ' дн.' : 'в срок'}</Text></View>
              <View style={[s.kpi, { borderLeftColor: C.cyan }]}><Text style={s.kpiL}>ГОТОВНОСТЬ</Text><Text style={s.kpiV}>{stats.avg}%</Text><View style={s.prog}><View style={[s.progI, { width: stats.avg + '%' }]} /></View></View>
              <View style={[s.kpi, { borderLeftColor: C.amber }]}><Text style={s.kpiL}>КРИТИЧЕСКИХ</Text><Text style={s.kpiV}>{stats.crit}</Text><Text style={s.kpiS}>из {stats.total} задач</Text></View>
            </View>
            <Card title={'График · ' + (view.mode === 'plan' ? 'план' : view.mode === 'cpm' ? 'без людей' : 'с людьми')} right={<Btn small kind="green" title="＋ Задача" onPress={() => setTaskForm({ name: '', work_type: '', subproject: '', responsible: '', parent: '', start_plan: iso(new Date()).split('-').reverse().join('.'), duration_qty: 5, duration_unit: 'Рабочие дни', status: 'Не начато', depends_on: '', link_type: 'FS', lag: 0 })} />}>
              {gantt ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ width: gantt.width }}>
                    {view.grid && <View style={s.gGrid}>{Array.from({ length: Math.ceil(gantt.days / 7) }).map((_, i) => (
                      <View key={i} style={{ position: 'absolute', left: 132 + i * 7 * view.dayW, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,.06)' }} />))}</View>}
                    {gantt.items.map(({ r, d, p }) => {
                      const t = r.node; const x = (v) => 132 + ((t0(v) - gantt.min) / D) * view.dayW;
                      const a = x(d.s), b = x(d.e) + view.dayW;
                      return (
                        <TouchableOpacity key={t.id} activeOpacity={0.8} onPress={() => { setSel(t.id); setEdit(null); }} style={{ height: view.rowH, justifyContent: 'center' }}>
                          {view.labels && <Text numberOfLines={1} style={{ position: 'absolute', left: 0, width: 126, fontSize: 10.5, color: t.critical ? '#ffb3ba' : C.ink2 }}>{clean(t.name)}</Text>}
                          {view.ghost && p.s && p.e && view.mode !== 'plan' && <View style={{ position: 'absolute', left: x(p.s), width: Math.max(3, x(p.e) + view.dayW - x(p.s)), top: view.rowH - 7, height: 3, borderRadius: 2, backgroundColor: 'rgba(127,147,173,.6)' }} />}
                          <View style={{ position: 'absolute', left: a, width: Math.max(5, b - a), height: Math.max(9, view.rowH - 13), borderRadius: 5, backgroundColor: t.critical ? C.red : (HUE[t.stage] || A), opacity: (t.progress || 0) >= 100 ? 0.5 : 0.95 }}>
                            <View style={{ width: Math.min(100, t.progress || 0) + '%', height: '100%', backgroundColor: 'rgba(255,255,255,.25)', borderRadius: 5 }} />
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                    <View style={{ position: 'absolute', left: x2(gantt, plan.deadline), top: 0, bottom: 0, width: 2, backgroundColor: C.red, opacity: 0.8 }} />
                  </View>
                </ScrollView>
              ) : <Text style={s.muted}>У задач нет дат — заполните «Начало план» и длительность.</Text>}
              <View style={s.legend}>
                {Object.entries(meta.stages || {}).slice(0, 8).map(([k, v]) => <View key={k} style={s.legItem}><View style={[s.legDot, { backgroundColor: HUE[k] || A }]} /><Text style={s.legTx}>{v}</Text></View>)}
                <View style={s.legItem}><View style={[s.legDot, { backgroundColor: C.red }]} /><Text style={s.legTx}>критический путь</Text></View>
              </View>
            </Card>
            <Card title="Сценарии «успеть в срок»">
              {(plan.scenarios || []).map((x) => (
                <View key={x.key} style={s.scen}>
                  <Text style={s.scenT}>{x.title}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <Text style={s.scenD}>{ru(x.finish_date)}</Text>
                    <Tag text={'−' + x.gain_days + ' дн.'} tone="info" />
                    <Tag text={x.meets_deadline ? 'в срок' : 'не успеть'} tone={x.meets_deadline ? 'done' : 'crit'} />
                  </View>
                </View>
              ))}
            </Card>
            <Card title="Рекомендации">
              {(plan.suggestions || []).map((x, i) => <Text key={i} style={s.sug}>• {x}</Text>)}
            </Card>
          </>
        ) : (
          <Card><Text style={s.emptyT}>Проект не выбран</Text><Text style={s.muted}>Нажмите «Обновить из облака» в «Настройках» или выберите проект сверху.</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}><Btn flex kind="primary" title="Обновить из облака" onPress={refresh} /><Btn flex title="Настройки" onPress={() => setTab('settings')} /></View></Card>
        ))}

        {tab === 'tree' && ds && (
          <>
            <View style={s.searchBox}><Text style={{ color: C.mut }}>⌕</Text>
              <TextInput style={s.searchInp} placeholder="Поиск задачи" placeholderTextColor={C.mut} value={query} onChangeText={setQuery} /></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
              {[['all', 'Все'], ['crit', 'Критические'], ['work', 'В работе'], ['done', 'Готово'], ['zero', 'Не начаты']].map(([k, t]) => <Chip key={k} title={t} on={filter === k} color={A} onPress={() => setFilter(k)} />)}
              {[['tree', 'дерево'], ['start', 'по дате'], ['slack', 'по резерву'], ['progress', 'по %']].map(([k, t]) => <Chip key={k} title={t} on={sort === k} color={C.violet} onPress={() => setSort(k)} />)}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              <Btn small flex title="Развернуть" onPress={() => setCollapsed(new Set())} />
              <Btn small flex title="Свернуть" onPress={() => setCollapsed(new Set(ds.tasks.map((t) => t.id)))} />
              <Btn small flex kind="green" title="＋ Задача" onPress={() => setTaskForm({ name: '', work_type: '', subproject: '', responsible: '', parent: '', start_plan: iso(new Date()).split('-').reverse().join('.'), duration_qty: 5, duration_unit: 'Рабочие дни', status: 'Не начато', depends_on: '', link_type: 'FS', lag: 0 })} />
            </View>
            {treeData.hidden > 0 && <View style={[s.ribbon, { borderColor: C.amber, backgroundColor: 'rgba(247,179,43,.12)' }]}>
              <Text style={[s.ribbonTx, { color: '#ffe6b8' }]}>Скрыто фильтрами: {treeData.hidden}</Text>
              <TouchableOpacity onPress={showEverything}><Text style={[s.x, { fontSize: 11, color: C.amber }]}>Показать всё</Text></TouchableOpacity></View>}
            {bulk.size > 0 && <View style={[s.ribbon, { borderColor: A, backgroundColor: 'rgba(47,125,255,.14)' }]}>
              <Text style={s.ribbonTx}>Выбрано: {bulk.size}</Text>
              <TouchableOpacity onPress={bulkDone}><Text style={[s.x, { fontSize: 11, color: C.cyan }]}>Готово 100%</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => setBulk(new Set())}><Text style={s.x}>×</Text></TouchableOpacity></View>}
            <View style={{ height: Math.min(H * 0.52, 460) }}>
              <ScrollView showsVerticalScrollIndicator={false} scrollEventThrottle={16}
                onScroll={(e) => setTreeM((m) => ({ ...m, off: e.nativeEvent.contentOffset.y }))}
                onContentSizeChange={(w, h) => setTreeM((m) => ({ ...m, ch: h }))}
                onLayout={(e) => setTreeM((m) => ({ ...m, vh: e.nativeEvent.layout.height }))}>
                {rows.map(({ node, depth, kids, open }) => {
                  const pct = node.agg && node.agg.kids ? node.agg.progress : (node.progress || 0);
                  const col = node.critical ? C.red : pct >= 100 ? C.green : (HUE[node.stage] || A);
                  return (
                    <TouchableOpacity key={node.id} activeOpacity={0.85} onPress={() => { setSel(node.id); setEdit(null); }}
                      onLongPress={() => { const c = new Set(bulk); c.has(node.id) ? c.delete(node.id) : c.add(node.id); setBulk(c); }}
                      style={[s.row, { paddingLeft: 6 + depth * 13 }, sel === node.id && { backgroundColor: 'rgba(47,125,255,.18)', borderLeftColor: C.cyan }, bulk.has(node.id) && { backgroundColor: 'rgba(34,211,238,.14)' }]}>
                      {kids ? <TouchableOpacity style={s.tog} onPress={() => toggle(node.id)}><Text style={{ color: C.cyan, fontSize: 13, lineHeight: 15 }}>{open ? '−' : '+'}</Text></TouchableOpacity> : <View style={s.togLeaf}><Text style={{ color: C.line2 }}>·</Text></View>}
                      <View style={[s.dot, { backgroundColor: col }]} />
                      <Text numberOfLines={1} style={[s.rowName, kids && { color: C.ink, fontWeight: '700' }]}>{clean(node.name)}</Text>
                      <Text style={s.rowPct}>{pct}%</Text>
                      <View style={s.rowBar}><View style={[s.rowBarI, { width: pct + '%', backgroundColor: col }]} /></View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <Rail m={treeM} color={A} />
            </View>
            <Text style={[s.muted, { marginTop: 8 }]}>Задач: {ds.tasks.length} · показано: {rows.filter((r) => !r.kids).length} · долгое нажатие — выделение</Text>
          </>
        )}

        {tab === 'people' && (
          <>
            <Card title={'Ответственные · ' + resps.length} right={<Btn small kind="cyan" title="Импорт" onPress={importResp} />}>
              <Field label="ФИО"><TextInput style={s.inp} value={respForm.name} onChangeText={(v) => setRespForm({ ...respForm, name: v })} placeholder="Коваль В.К." placeholderTextColor={C.mut} /></Field>
              <Field label="Должность"><TextInput style={s.inp} value={respForm.position} onChangeText={(v) => setRespForm({ ...respForm, position: v })} placeholder="Конструктор" placeholderTextColor={C.mut} /></Field>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="E-mail"><TextInput style={s.inp} value={respForm.email} onChangeText={(v) => setRespForm({ ...respForm, email: v })} placeholderTextColor={C.mut} autoCapitalize="none" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Телефон"><TextInput style={s.inp} value={respForm.phone} onChangeText={(v) => setRespForm({ ...respForm, phone: v })} placeholderTextColor={C.mut} /></Field></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn flex kind="primary" title={respForm.id ? 'Сохранить' : 'Добавить'} onPress={saveResp} />
                {respForm.id ? <Btn flex title="Новая запись" onPress={() => setRespForm({ id: null, name: '', position: '', email: '', phone: '' })} /> : null}
              </View>
              <TextInput style={[s.inp, { marginTop: 12 }]} value={respQ} onChangeText={setRespQ} placeholder="Поиск по справочнику" placeholderTextColor={C.mut} />
              {resps.filter((r) => !respQ || String(r.name).toLowerCase().includes(respQ.toLowerCase())).map((r) => (
                <View key={r.id} style={s.person}>
                  <View style={s.avatar}><Text style={s.avatarTx}>{initials(r.name)}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.personName}>{r.name}</Text>
                    <Text style={s.muted}>{r.position || '—'} · задач: {r.tasks}</Text>
                  </View>
                  <Btn small title="✎" onPress={() => setRespForm({ id: r.id, name: r.name, position: r.position || '', email: r.email || '', phone: r.phone || '' })} />
                  <Btn small kind="danger" title="✕" onPress={() => delResp(r)} />
                </View>
              ))}
              {!resps.length && <Text style={s.muted}>Справочник пуст — нажмите «Импорт», чтобы собрать исполнителей из задач.</Text>}
            </Card>
            <Card title="Перегрузки" right={<Btn small title={showOver ? 'Свернуть' : 'По дням'} onPress={() => setShowOver(!showOver)} />}>
              {overload.length ? overload.map((o) => (
                <View key={o.name} style={s.person}>
                  <View style={[s.avatar, { backgroundColor: C.amber }]}><Text style={s.avatarTx}>{initials(o.name)}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.personName}>{o.name}</Text>
                    <Text style={s.muted}>{ru(o.first)} → {ru(o.last)} · пик {Number(o.max).toFixed(2)} / {o.capacity}</Text>
                    <View style={s.load}><View style={[s.loadI, { width: Math.min(100, (o.max / Math.max(1, o.capacity)) * 50) + '%' }]} /></View>
                  </View>
                  <Tag text={o.days + ' дн.'} tone="crit" />
                </View>
              )) : <Text style={s.muted}>Перегрузок нет — загрузка укладывается в ёмкость.</Text>}
              {showOver && (plan ? plan.conflicts : []).map((c, i) => (
                <View key={i} style={s.depRow}><Text style={s.depTx}>{ru(c.date)} · {c.name}</Text><Tag text={Number(c.units || 0).toFixed(2) + ' / ' + c.capacity} tone="crit" /></View>
              ))}
            </Card>
          </>
        )}

        {tab === 'links' && ds && (
          <Card title={'Связи · ' + allLinks.length} right={<Btn small kind="cyan" title="＋ Связь" onPress={() => setLinkForm({ number: selNode ? String(selNode.number) : '', depends: '', type: 'FS', lag: 0 })} />}>
            {allLinks.map((l) => (
              <View key={l.id} style={s.linkRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.linkT}>{clean(l.work_name)}</Text>
                  <Text style={s.muted}>зависит от «{clean(l.dep_name)}» · лаг {l.lag || 0} дн.</Text>
                </View>
                <Tag text={l.type} tone={l.type === 'NONE' ? undefined : l.type === 'FS' ? 'info' : l.type === 'SS' ? 'cyan' : 'violet'} />
                <Btn small kind="danger" title="✕" onPress={() => delLink(l)} />
              </View>
            ))}
            {!allLinks.length && <Text style={s.muted}>Связей нет. Свяжите «Производство» с «Проектированием» по FS — план пойдёт по цепочке.</Text>}
          </Card>
        )}

        {tab === 'fields' && (
          <Card title="Пользовательские поля" right={<Btn small title="Обновить" onPress={loadFields} />}>
            {fields.map((f) => (
              <View key={f.id} style={s.linkRow}>
                <View style={{ flex: 1 }}><Text style={s.linkT}>{f.label}</Text><Text style={s.muted}>{f.key} · {f.type}</Text></View>
                <Tag text={f.visible ? 'видимо' : 'скрыто'} tone={f.visible ? 'done' : undefined} />
                {f.visible ? <Btn small kind="danger" title="Скрыть" onPress={() => hideField(f.id)} /> : null}
              </View>
            ))}
            {!fields.length && <Text style={s.muted}>Полей пока нет — создайте первое ниже.</Text>}
            <View style={{ height: 12 }} />
            <Field label="Ключ (латиница)"><TextInput style={s.inp} value={nf.key} onChangeText={(v) => setNf({ ...nf, key: v })} autoCapitalize="none" placeholder="site_ready" placeholderTextColor={C.mut} /></Field>
            <Field label="Название"><TextInput style={s.inp} value={nf.label} onChangeText={(v) => setNf({ ...nf, label: v })} placeholder="Готовность площадки" placeholderTextColor={C.mut} /></Field>
            <Field label="Тип"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {['text', 'int', 'float', 'date', 'bool', 'list'].map((t) => <Chip key={t} title={t} on={nf.type === t} color={A} onPress={() => setNf({ ...nf, type: t })} />)}</ScrollView></Field>
            {nf.type === 'list' && <Field label="Значения (JSON)"><TextInput style={s.inp} value={nf.options} onChangeText={(v) => setNf({ ...nf, options: v })} placeholder='["Готово","Нет"]' placeholderTextColor={C.mut} autoCapitalize="none" /></Field>}
            <Btn kind="primary" title="Создать поле" onPress={addField} />
            <Text style={[s.muted, { marginTop: 8 }]}>Поле появится в «Управлении проектами» после синхронизации и перезапуска той программы.</Text>
          </Card>
        )}

        {tab === 'settings' && (
          <>
            <Card title="Облако Mail" right={<Tag text={cfg.has_secret ? 'ключ сохранён' : 'нет пароля'} tone={cfg.has_secret ? 'done' : 'crit'} />}>
              <Field label="Логин (почта Mail)"><TextInput style={s.inp} value={cfg.sync_user} onChangeText={(v) => setCfg({ ...cfg, sync_user: v })} autoCapitalize="none" placeholder="name@mail.ru" placeholderTextColor={C.mut} /></Field>
              <Field label="Пароль внешнего приложения"><TextInput style={s.inp} value={secret} onChangeText={setSecret} secureTextEntry placeholder={cfg.has_secret ? 'сохранён — введите новый для замены' : 'из Mail ID → Безопасность'} placeholderTextColor={C.mut} /></Field>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Папка базы"><TextInput style={s.inp} value={cfg.basa_dir} onChangeText={(v) => setCfg({ ...cfg, basa_dir: v })} autoCapitalize="none" placeholderTextColor={C.mut} /></Field></View>
                <View style={{ flex: 1 }}><Field label="Устройство"><TextInput style={s.inp} value={cfg.device_name} onChangeText={(v) => setCfg({ ...cfg, device_name: v })} placeholder="Телефон" placeholderTextColor={C.mut} /></Field></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn flex kind="primary" title="Сохранить и подключить" onPress={() => run(async () => { await persist(); setSecret(''); const r = await call('basa.refresh'); setProjects(r.projects);
                  if (r.projects.length) { const id = r.projects[0].id; setPid(id); setData(await call('basa.project', { id })); await loadResps(); setTab('plan'); }
                  toast({ text: 'Подключено: проектов ' + r.projects.length, tone: 'ok' }); })} />
                <Btn flex title="Только сохранить" onPress={() => run(async () => { await persist(); setSecret(''); toast({ text: 'Настройки сохранены', tone: 'ok' }); })} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Btn flex kind="cyan" title="Обновить из облака" onPress={refresh} />
                <Btn flex kind="green" title="Синхронизировать" onPress={doSync} />
              </View>
              <Text style={[s.muted, { marginTop: 10 }]}>Пароль хранится только на телефоне в защищённом хранилище. Обычный пароль почты не подходит — нужен пароль внешнего приложения из Mail ID.</Text>
            </Card>
            <Card title="Сохранённые виды">
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[s.inp, { flex: 1 }]} value={viewName} onChangeText={setViewName} placeholder="Название вида" placeholderTextColor={C.mut} />
                <Btn kind="primary" title="Сохранить" onPress={saveView} />
              </View>
              {views.map((v) => (
                <View key={v.name} style={s.linkRow}>
                  <Text style={[s.linkT, { flex: 1 }]}>{v.name}</Text>
                  <Btn small kind="cyan" title="Применить" onPress={() => applyView(v)} />
                  <Btn small kind="danger" title="✕" onPress={() => delView(v.name)} />
                </View>
              ))}
              {!views.length && <Text style={s.muted}>Сохраняйте наборы фильтров и настроек, чтобы быстро возвращаться к ним.</Text>}
            </Card>
            <Card title="Обновление приложения">
              <Btn kind="cyan" title="Проверить обновление" onPress={() => run(async () => setUpd(await call('update.check')))} />
              {upd && <View style={{ marginTop: 10 }}>
                <Text style={s.muted}>Установлено {upd.current} · в релизе {upd.version}</Text>
                <Text style={{ color: upd.has_update ? C.amber : C.green, marginTop: 4, fontWeight: '700' }}>{upd.has_update ? 'Доступна новая версия' : 'Версия актуальна'}</Text>
                {upd.has_update && <View style={{ marginTop: 8 }}><Btn kind="primary" title="Скачать APK" onPress={() => run(async () => { const r = await call('update.install', upd); toast({ text: r.message, tone: 'ok' }); })} /></View>}
              </View>}
            </Card>
            <Card title="Как считается план">
              <Text style={s.sug}>• Расчётное начало = максимум из планового начала и ограничений предшественников.</Text>
              <Text style={s.sug}>• FS: финиш + лаг + 1 рабочий день. SS: старт + лаг. FF/SF: финиш/старт + лаг − длительность.</Text>
              <Text style={s.sug}>• Окончание = начало + длительность в рабочих днях.</Text>
              <Text style={s.sug}>• Ползунок «Люди»: 100% — полное выравнивание, 0% — исполнители не влияют на даты.</Text>
              <Text style={s.sug}>• Правки уходят в общую базу по кнопке «Синхронизировать».</Text>
            </Card>
          </>
        )}
      </ScrollView>

      <Modal visible={pick} transparent animationType="fade" onRequestClose={() => setPick(false)}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { maxHeight: H * 0.86 }]}>
            <View style={s.sheetH}>
              <Text style={s.sheetT}>Проекты · {projects.length}</Text>
              <TouchableOpacity onPress={() => setPick(false)}><Text style={s.x}>×</Text></TouchableOpacity>
            </View>
            <TextInput style={[s.inp, { margin: 12 }]} value={pickQ} onChangeText={setPickQ} placeholder="Поиск проекта" placeholderTextColor={C.mut} autoFocus />
            <View style={{ flex: 1, paddingHorizontal: 12 }}>
              <ScrollView showsVerticalScrollIndicator={false} scrollEventThrottle={16}
                onScroll={(e) => setPickM((m) => ({ ...m, off: e.nativeEvent.contentOffset.y }))}
                onContentSizeChange={(w, h) => setPickM((m) => ({ ...m, ch: h }))}
                onLayout={(e) => setPickM((m) => ({ ...m, vh: e.nativeEvent.layout.height }))}>
                {shownProjects.map((p) => (
                  <TouchableOpacity key={p.id} style={[s.projRow, String(p.id) === String(pid) && { borderColor: A, backgroundColor: 'rgba(47,125,255,.14)' }]} onPress={() => run(() => openProject(p.id))}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.projRowT}>{p.name}</Text>
                      <Text style={s.muted}>срок {ru(p.deadline) || '—'}{p.contract_date ? ' · договор ' + ru(p.contract_date) : ''}</Text>
                    </View>
                    {String(p.id) === String(pid) && <Tag text="текущий" tone="cyan" />}
                  </TouchableOpacity>
                ))}
                {!shownProjects.length && <Text style={[s.muted, { padding: 14 }]}>Ничего не найдено.</Text>}
                <View style={{ height: 16 }} />
              </ScrollView>
              <Rail m={pickM} color={A} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, padding: 12 }}>
              <Btn flex kind="cyan" title="Обновить из облака" onPress={() => { setPick(false); refresh(); }} />
              <Btn flex title="Закрыть" onPress={() => setPick(false)} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!selNode} transparent animationType="slide" onRequestClose={() => { setSel(null); setEdit(null); }}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { maxHeight: H * 0.92 }]}>
            {selNode && (
              <>
                <View style={s.sheetH}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.sheetT} numberOfLines={2}>{clean(selNode.name)}</Text>
                    <Text style={s.muted}>№ {selNode.number} · {selNode.work_type || selNode.stage_ru || 'задача'}</Text>
                  </View>
                  <Tag text={noPeople ? 'без людей' : view.people < 100 ? 'люди ' + view.people + '%' : 'с людьми'} tone={noPeople ? 'warn' : 'done'} />
                  <TouchableOpacity onPress={() => { setSel(null); setEdit(null); }}><Text style={s.x}>×</Text></TouchableOpacity>
                </View>
                <ScrollView style={{ paddingHorizontal: 14 }} showsVerticalScrollIndicator={false}>
                  <View style={s.metaGrid}>
                    <Text style={s.metaL}>План</Text><Text style={s.metaV}>{ru(selNode.start_plan)} → {ru(selNode.end_plan)}</Text>
                    <Text style={s.metaL}>CPM</Text><Text style={[s.metaV, { color: '#bcd6ff' }]}>{ru(selNode.es)} → {ru(selNode.ef)}</Text>
                    <Text style={s.metaL}>С людьми</Text><Text style={[s.metaV, { color: C.cyan }, noPeople && { opacity: 0.4, textDecorationLine: 'line-through' }]}>{ru(selNode.level_start)} → {ru(selNode.level_end)}</Text>
                    <Text style={s.metaL}>Факт</Text><Text style={s.metaV}>{ru(selNode.start_fact)} → {ru(selNode.end_fact)}</Text>
                    <Text style={s.metaL}>Резерв</Text><Text style={[s.metaV, { color: selNode.critical ? '#ffb3ba' : '#a9f0cb' }]}>{selNode.slack == null ? '—' : selNode.slack + ' дн.'}</Text>
                  </View>
                  {breakdown && (
                    <View style={[s.calc, noPeople && { borderColor: C.amber }]}>
                      <View style={s.calcR}><Text style={s.calcK}>Плановое начало</Text><Text style={s.calcV}>{ru(breakdown.planStart)}</Text></View>
                      {breakdown.preds.map((x) => (
                        <View key={x.l.id} style={s.calcR}>
                          <Text style={s.calcK}>{x.l.type} · {clean(x.p ? x.p.name : x.l.dep_name)}{'\n'}{x.rule || 'нет дат'}</Text>
                          <Text style={s.calcV}>{x.limit ? ru(x.limit) : '—'}</Text>
                        </View>
                      ))}
                      <View style={s.calcR}><Text style={s.calcK}>Начало без людей</Text><Text style={[s.calcV, { color: C.cyan, fontWeight: '700' }]}>{ru(breakdown.esBase)}</Text></View>
                      <View style={s.calcR}><Text style={s.calcK}>Длительность</Text><Text style={s.calcV}>{breakdown.dur} раб. дн.</Text></View>
                      <View style={[s.calcR, noPeople && { opacity: 0.4 }]}><Text style={s.calcK}>Сдвиг из-за людей</Text><Text style={[s.calcV, { color: C.amber }]}>+{breakdown.levFull} дн.</Text></View>
                      <View style={s.calcR}><Text style={s.calcK}>Применено ({view.people}%)</Text><Text style={s.calcV}>{breakdown.levApplied} дн.</Text></View>
                      <View style={s.calcR}><Text style={s.calcK}>Итоговое начало</Text><Text style={[s.calcV, { color: C.cyan, fontWeight: '700' }]}>{ru(breakdown.esFinal)}</Text></View>
                      <View style={s.calcR}><Text style={s.calcK}>Итоговое окончание</Text><Text style={[s.calcV, { color: C.cyan, fontWeight: '700' }]}>{ru(breakdown.efFinal)}</Text></View>
                      <View style={{ marginTop: 10 }}><Sw amber on={noPeople} set={(v) => setPeople(v ? 0 : 100)} label="Не учитывать людей" color={C.amber} /></View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                        <Slider value={view.people} step={5} onChange={setPeople} color={noPeople ? C.green : C.amber} width={200} />
                        <Text style={{ color: noPeople ? C.green : C.amber, fontWeight: '700' }}>{view.people}%</Text>
                      </View>
                      <View style={{ marginTop: 8, gap: 6 }}>
                        <Sw on={calc.preds} set={(v) => setCalc({ ...calc, preds: v })} label="Учитывать предшественников" color={A} />
                        <Sw on={calc.notBefore} set={(v) => setCalc({ ...calc, notBefore: v })} label="Не раньше планового начала" color={A} />
                      </View>
                      <Text style={[s.muted, { marginTop: 8 }]}>Длительность для сценария: {breakdown.dur} дн.</Text>
                      <Slider value={breakdown.dur} min={1} max={180} onChange={(v) => setCalc({ ...calc, dur: v })} color={C.green} width={260} />
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <Btn small flex title="Сбросить сценарий" onPress={() => { setCalc({ preds: true, notBefore: true, dur: null }); setPeople(100); }} />
                        <Btn small flex kind="cyan" title="На график" onPress={() => { setSel(null); setTab('plan'); }} />
                      </View>
                    </View>
                  )}
                  {!edit ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
                      <Btn flex kind="primary" title="Изменить" onPress={() => setEdit({ number: selNode.number, patch: { name: clean(selNode.name), responsible: selNode.responsible || '', status: selNode.status || '', progress: selNode.progress || 0, start_plan: selNode.start_plan ? ru(selNode.start_plan) : '', duration_qty: selNode.duration_days || 1, duration_unit: 'Рабочие дни' } })} />
                      <Btn flex kind="danger" title="Удалить" onPress={delWork} />
                    </View>
                  ) : (
                    <View style={{ marginVertical: 12 }}>
                      <Field label="Наименование"><TextInput style={s.inp} value={edit.patch.name} onChangeText={(v) => setEdit({ ...edit, patch: { ...edit.patch, name: v } })} placeholderTextColor={C.mut} /></Field>
                      <Field label="Ответственный"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        <Chip title="— нет —" on={!edit.patch.responsible} color={A} onPress={() => setEdit({ ...edit, patch: { ...edit.patch, responsible: '' } })} />
                        {respNames.map((n) => <Chip key={n} title={n} on={edit.patch.responsible === n} color={A} onPress={() => setEdit({ ...edit, patch: { ...edit.patch, responsible: n } })} />)}
                      </ScrollView></Field>
                      <Field label="Статус"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {Array.from(new Set(['Не начато', 'В работе', 'Выполнено', ...uniq('status')])).map((st) => <Chip key={st} title={st} on={edit.patch.status === st} color={C.green} onPress={() => setEdit({ ...edit, patch: { ...edit.patch, status: st } })} />)}
                      </ScrollView></Field>
                      <Field label={'Готовность: ' + edit.patch.progress + '%'}><Slider value={edit.patch.progress} step={5} onChange={(v) => setEdit({ ...edit, patch: { ...edit.patch, progress: v } })} color={C.green} width={280} /></Field>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}><Field label="Начало ДД.ММ.ГГГГ"><TextInput style={s.inp} value={edit.patch.start_plan} onChangeText={(v) => setEdit({ ...edit, patch: { ...edit.patch, start_plan: v } })} placeholderTextColor={C.mut} /></Field></View>
                        <View style={{ width: 110 }}><Field label="Длительность"><TextInput style={s.inp} keyboardType="numeric" value={String(edit.patch.duration_qty)} onChangeText={(v) => setEdit({ ...edit, patch: { ...edit.patch, duration_qty: Number(v) || 0 } })} placeholderTextColor={C.mut} /></Field></View>
                      </View>
                      <Field label="Единица"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {UNITS.map((u) => <Chip key={u} title={u} on={edit.patch.duration_unit === u} color={A} onPress={() => setEdit({ ...edit, patch: { ...edit.patch, duration_unit: u } })} />)}</ScrollView></Field>
                      <View style={{ flexDirection: 'row', gap: 8 }}><Btn flex kind="primary" title="Сохранить" onPress={saveWork} /><Btn flex title="Отмена" onPress={() => setEdit(null)} /></View>
                    </View>
                  )}
                  <Text style={s.secT}>ИЕРАРХИЯ</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                    <Chip title="корневая" on={!parentOf(selNode)} color={C.cyan} onPress={() => reparent(selNode.id, null)} />
                    {merged.filter((t) => t.id !== selNode.id && !descendants(selNode.id).has(t.id)).map((t) => (
                      <Chip key={t.id} title={clean(t.name)} on={parentOf(selNode) && parentOf(selNode).id === t.id} color={A} onPress={() => reparent(selNode.id, t.id)} />))}
                  </ScrollView>
                  <Text style={s.secT}>ЗАВИСИМОСТИ</Text>
                  {allLinks.filter((l) => l.succ_id === selNode.id).map((l) => (
                    <View key={l.id} style={s.depRow}>
                      <Tag text={l.type} tone={l.type === 'NONE' ? undefined : 'info'} />
                      <Text style={[s.depTx, { flex: 1 }]} numberOfLines={1}>{clean(l.dep_name)}</Text>
                      <Text style={s.muted}>{l.lag || 0} дн.</Text>
                      <Btn small kind="danger" title="✕" onPress={() => delLink(l)} />
                    </View>
                  ))}
                  <Btn small kind="cyan" title="＋ Зависимость" onPress={() => setLinkForm({ number: String(selNode.number), depends: '', type: 'FS', lag: 0 })} />
                  <View style={{ height: 24 }} />
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!taskForm} transparent animationType="fade" onRequestClose={() => setTaskForm(null)}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { maxHeight: H * 0.9 }]}>
            <View style={s.sheetH}><Text style={s.sheetT}>Новая задача</Text><TouchableOpacity onPress={() => setTaskForm(null)}><Text style={s.x}>×</Text></TouchableOpacity></View>
            {taskForm && (
              <ScrollView style={{ paddingHorizontal: 14 }} showsVerticalScrollIndicator={false}>
                <Field label="Наименование"><TextInput style={s.inp} value={taskForm.name} onChangeText={(v) => setTaskForm({ ...taskForm, name: v })} placeholder="Изготовление корпуса" placeholderTextColor={C.mut} autoFocus /></Field>
                <Field label="Входит в задачу"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <Chip title="корневая" on={!taskForm.parent} color={A} onPress={() => setTaskForm({ ...taskForm, parent: '' })} />
                  {merged.map((t) => <Chip key={t.id} title={clean(t.name)} on={String(taskForm.parent) === String(t.number)} color={A} onPress={() => setTaskForm({ ...taskForm, parent: String(t.number) })} />)}
                </ScrollView></Field>
                <Field label="Ответственный"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <Chip title="— нет —" on={!taskForm.responsible} color={A} onPress={() => setTaskForm({ ...taskForm, responsible: '' })} />
                  {respNames.map((n) => <Chip key={n} title={n} on={taskForm.responsible === n} color={A} onPress={() => setTaskForm({ ...taskForm, responsible: n })} />)}
                </ScrollView></Field>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Field label="Начало"><TextInput style={s.inp} value={taskForm.start_plan} onChangeText={(v) => setTaskForm({ ...taskForm, start_plan: v })} placeholderTextColor={C.mut} /></Field></View>
                  <View style={{ width: 110 }}><Field label="Длительность"><TextInput style={s.inp} keyboardType="numeric" value={String(taskForm.duration_qty)} onChangeText={(v) => setTaskForm({ ...taskForm, duration_qty: Number(v) || 0 })} placeholderTextColor={C.mut} /></Field></View>
                </View>
                <Field label="Единица"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {UNITS.map((u) => <Chip key={u} title={u} on={taskForm.duration_unit === u} color={A} onPress={() => setTaskForm({ ...taskForm, duration_unit: u })} />)}</ScrollView></Field>
                <Field label="Вид работ"><TextInput style={s.inp} value={taskForm.work_type} onChangeText={(v) => setTaskForm({ ...taskForm, work_type: v })} placeholder="Изготовление" placeholderTextColor={C.mut} /></Field>
                <Text style={s.secT}>ЗАВИСИМОСТЬ (НЕОБЯЗАТЕЛЬНО)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                  <Chip title="нет" on={!taskForm.depends_on} color={A} onPress={() => setTaskForm({ ...taskForm, depends_on: '' })} />
                  {merged.map((t) => <Chip key={t.id} title={clean(t.name)} on={String(taskForm.depends_on) === String(t.number)} color={A} onPress={() => setTaskForm({ ...taskForm, depends_on: String(t.number) })} />)}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                  {LINKS.map(([k, v]) => <Chip key={k} title={k + ' · ' + v} on={taskForm.link_type === k} color={C.violet} onPress={() => setTaskForm({ ...taskForm, link_type: k })} />)}
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 14 }}>
                  <Btn flex title="Отмена" onPress={() => setTaskForm(null)} />
                  <Btn flex kind="primary" title="Создать задачу" onPress={createTask} />
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!linkForm} transparent animationType="fade" onRequestClose={() => setLinkForm(null)}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { maxHeight: H * 0.8 }]}>
            <View style={s.sheetH}><Text style={s.sheetT}>Зависимость</Text><TouchableOpacity onPress={() => setLinkForm(null)}><Text style={s.x}>×</Text></TouchableOpacity></View>
            {linkForm && (
              <ScrollView style={{ paddingHorizontal: 14 }} showsVerticalScrollIndicator={false}>
                <Text style={s.secT}>ПРЕЕМНИК</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                  {merged.map((t) => <Chip key={t.id} title={clean(t.name)} on={String(linkForm.number) === String(t.number)} color={A} onPress={() => setLinkForm({ ...linkForm, number: String(t.number) })} />)}
                </ScrollView>
                <Text style={s.secT}>ЗАВИСИТ ОТ</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                  {merged.filter((t) => String(t.number) !== String(linkForm.number)).map((t) => <Chip key={t.id} title={clean(t.name)} on={String(linkForm.depends) === String(t.number)} color={C.cyan} onPress={() => setLinkForm({ ...linkForm, depends: String(t.number) })} />)}
                </ScrollView>
                <Text style={s.secT}>ТИП</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
                  {LINKS.map(([k, v]) => <Chip key={k} title={k + ' · ' + v} on={linkForm.type === k} color={C.violet} onPress={() => setLinkForm({ ...linkForm, type: k })} />)}
                </ScrollView>
                <Field label="Лаг, дней"><TextInput style={s.inp} keyboardType="numeric" value={String(linkForm.lag)} onChangeText={(v) => setLinkForm({ ...linkForm, lag: Number(v) || 0 })} placeholderTextColor={C.mut} /></Field>
                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 14 }}>
                  <Btn flex title="Отмена" onPress={() => setLinkForm(null)} />
                  <Btn flex kind="primary" title="Добавить связь" onPress={addLink} />
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <View style={s.toasts} pointerEvents="box-none">
        {toasts.map((t) => (
          <View key={t.id} style={[s.toast, { borderLeftColor: t.tone === 'ok' ? C.green : t.tone === 'warn' ? C.amber : t.tone === 'err' ? C.red : A }]}>
            <Text style={s.toastTx}>{t.text}</Text>
            {t.action && <TouchableOpacity onPress={() => { t.action.fn(); setToasts((x) => x.filter((i) => i.id !== t.id)); }}><Text style={s.toastBtn}>{t.action.label}</Text></TouchableOpacity>}
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}
function x2(g, date) { return 132 + ((t0(date) - g.min) / D) * 12; }

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  bootWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  bootTitle: { color: C.ink, fontSize: 22, fontWeight: '800', letterSpacing: 2, marginTop: 18 },
  bootSub: { color: C.mut, fontSize: 12, marginTop: 4 },
  bootStep: { color: C.cyan, fontSize: 13, marginTop: 14 },
  bootErr: { color: '#ffb3ba', fontSize: 12, marginTop: 14, textAlign: 'center' },
  hdr: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: C.surf, borderBottomWidth: 1, borderBottomColor: C.line },
  mark: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  markIn: { width: 14, height: 14, borderRadius: 5, backgroundColor: C.bg, borderWidth: 1, borderColor: C.cyan },
  brand: { color: C.ink, fontSize: 14, fontWeight: '800', letterSpacing: 1.4 },
  brandSub: { color: C.mut, fontSize: 10.5, marginTop: 1 },
  cloudChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  syncBtn: { borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, minWidth: 128, alignItems: 'center' },
  syncTx: { color: '#fff', fontWeight: '700', fontSize: 12 },
  projBtn: { flexDirection: 'row', alignItems: 'center', margin: 10, marginBottom: 6, padding: 12, borderRadius: 14, backgroundColor: C.surf2, borderWidth: 1, borderColor: C.line2 },
  projLabel: { color: C.mut, fontSize: 9.5, letterSpacing: 1.2 },
  projName: { color: C.ink, fontSize: 16, fontWeight: '700', marginTop: 2 },
  railBar: { maxHeight: 52, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.bg2 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.surf, borderWidth: 1, borderColor: C.line, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 5 },
  toolL: { color: C.mut, fontSize: 9, letterSpacing: 1 },
  toolV: { color: C.cyan, fontSize: 11, minWidth: 26, textAlign: 'right', fontWeight: '700' },
  sw: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  swTrack: { width: 34, height: 19, borderRadius: 10, backgroundColor: '#22303f', borderWidth: 1, borderColor: C.line2, justifyContent: 'center' },
  swKnob: { position: 'absolute', left: 2, width: 13, height: 13, borderRadius: 7, backgroundColor: C.mut },
  swLabel: { color: C.ink2, fontSize: 11.5 },
  slTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.10)', overflow: 'hidden' },
  slThumb: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff', borderWidth: 3 },
  swatch: { width: 20, height: 20, borderRadius: 6, marginLeft: 4 },
  btn: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  btnSm: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9 },
  btnTx: { fontWeight: '700', fontSize: 12.5 },
  chip: { borderWidth: 1, borderColor: C.line2, backgroundColor: C.surf2, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  chipTx: { color: C.mut, fontSize: 11.5, fontWeight: '600' },
  tabs: { maxHeight: 46, borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10, backgroundColor: C.surf, marginVertical: 6 },
  tabTx: { color: C.mut, fontSize: 12.5, fontWeight: '700' },
  ribbon: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, padding: 10, marginHorizontal: 12, marginTop: 8 },
  ribbonTx: { flex: 1, color: C.ink2, fontSize: 12 },
  x: { color: C.ink2, fontSize: 17, paddingHorizontal: 4 },
  card: { backgroundColor: C.surf, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 14, marginBottom: 12 },
  cardH: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  cardBar: { width: 16, height: 3, borderRadius: 2, backgroundColor: C.cyan },
  cardT: { color: C.ink2, fontSize: 11, letterSpacing: 1.2, fontWeight: '800', textTransform: 'uppercase' },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpi: { flexGrow: 1, flexBasis: '46%', backgroundColor: C.surf, borderWidth: 1, borderColor: C.line, borderLeftWidth: 3, borderRadius: 14, padding: 12 },
  kpiL: { color: C.mut, fontSize: 9, letterSpacing: 1.1 },
  kpiV: { color: C.ink, fontSize: 19, fontWeight: '800', marginTop: 4 },
  kpiS: { color: C.ink2, fontSize: 10.5, marginTop: 3 },
  prog: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.08)', marginTop: 8, overflow: 'hidden' },
  progI: { height: 6, backgroundColor: C.green },
  gGrid: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legDot: { width: 9, height: 9, borderRadius: 3 },
  legTx: { color: C.mut, fontSize: 10 },
  scen: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  scenT: { color: C.ink, fontSize: 13 },
  scenD: { color: C.cyan, fontSize: 12, fontWeight: '700' },
  sug: { color: C.ink2, fontSize: 12.5, lineHeight: 19, marginBottom: 6 },
  muted: { color: C.mut, fontSize: 11.5 },
  emptyT: { color: C.ink, fontSize: 15, fontWeight: '700', marginBottom: 6 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surf, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12 },
  searchInp: { flex: 1, color: C.ink, paddingVertical: 10, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingRight: 8, borderRadius: 11, borderLeftWidth: 2, borderLeftColor: 'transparent', marginBottom: 2 },
  tog: { width: 22, height: 22, borderRadius: 7, borderWidth: 1, borderColor: C.line2, backgroundColor: C.surf2, alignItems: 'center', justifyContent: 'center' },
  togLeaf: { width: 22, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rowName: { flex: 1, color: C.ink2, fontSize: 12.5 },
  rowPct: { color: C.mut, fontSize: 10.5, minWidth: 32, textAlign: 'right' },
  rowBar: { position: 'absolute', left: 34, right: 8, bottom: 2, height: 2, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.07)' },
  rowBarI: { height: 2, borderRadius: 2 },
  rail: { position: 'absolute', right: 1, top: 0, bottom: 0, width: 4, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.07)' },
  railThumb: { position: 'absolute', left: 0, right: 0, borderRadius: 3 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderWidth: 1, borderColor: C.line, borderRadius: 12, marginBottom: 8, backgroundColor: C.surf2 },
  avatar: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.cyan, alignItems: 'center', justifyContent: 'center' },
  avatarTx: { color: '#04222a', fontWeight: '800', fontSize: 12 },
  personName: { color: C.ink, fontSize: 13, fontWeight: '600' },
  load: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.08)', marginTop: 5, overflow: 'hidden' },
  loadI: { height: 6, backgroundColor: C.amber },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line },
  linkT: { color: C.ink, fontSize: 13 },
  depRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderWidth: 1, borderColor: C.line, borderRadius: 11, marginBottom: 6, backgroundColor: C.surf2 },
  depTx: { color: C.ink2, fontSize: 12 },
  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  tagTx: { fontSize: 10.5, fontWeight: '700' },
  fLabel: { color: C.mut, fontSize: 9.5, letterSpacing: 1, marginBottom: 5, textTransform: 'uppercase' },
  inp: { backgroundColor: C.surf2, borderWidth: 1, borderColor: C.line2, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, color: C.ink, fontSize: 13.5 },
  backdrop: { flex: 1, backgroundColor: 'rgba(4,7,11,.78)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.surf, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: C.line2, paddingBottom: 10 },
  sheetH: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: C.line },
  sheetT: { color: C.ink, fontSize: 15.5, fontWeight: '700', flex: 1 },
  projRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 13, borderWidth: 1, borderColor: C.line, borderRadius: 13, marginBottom: 8, backgroundColor: C.surf2 },
  projRowT: { color: C.ink, fontSize: 14, fontWeight: '600' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 },
  metaL: { color: C.mut, fontSize: 10.5, width: 92, paddingVertical: 3, textTransform: 'uppercase' },
  metaV: { color: C.ink, fontSize: 12.5, flex: 1, paddingVertical: 3, fontWeight: '600' },
  calc: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, marginTop: 12, backgroundColor: C.bg2 },
  calcR: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(36,52,73,.6)' },
  calcK: { flex: 1, color: C.mut, fontSize: 11.5 },
  calcV: { color: C.ink, fontSize: 12.5 },
  secT: { color: C.cyan, fontSize: 10, letterSpacing: 1.4, fontWeight: '800', marginTop: 14, marginBottom: 8 },
  toasts: { position: 'absolute', left: 12, right: 12, bottom: 14 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.over, borderWidth: 1, borderColor: C.line2, borderLeftWidth: 3, borderRadius: 13, padding: 12, marginTop: 8 },
  toastTx: { flex: 1, color: C.ink, fontSize: 12.5 },
  toastBtn: { color: C.cyan, fontSize: 12, fontWeight: '700', borderWidth: 1, borderColor: C.line2, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }
});