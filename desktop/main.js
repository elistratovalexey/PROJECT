const { app, BrowserWindow, Menu, shell, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const Database = require('better-sqlite3');

const drv = require('./core/driver-node');
const repo = require('./core/repo');
const { createApi } = require('./core/api');
const { createWebDAV } = require('./core/webdav');
const basa = require('./core/basa');
const basaWrite = require('./core/basa-write');
const basaSyncMod = require('./core/basa-sync');
const basaFields = require('./core/basa-fields');
const basaExtra = require('./core/basa-extra');
const basaResp = require('./core/basa-resp');
const updater = require('./core/updater');

let api = null, win = null, basaDb = null;

function secretPaths() {
  const u = app.getPath('userData');
  return ['secret.bin', 'secret.txt', 'pm-secret.txt', 'pm_secret.txt'].map((f) => path.join(u, f));
}
function getSecret() {
  for (const p of secretPaths()) {
    try {
      if (!fs.existsSync(p)) continue;
      const buf = fs.readFileSync(p);
      if (!buf.length) continue;
      if (safeStorage.isEncryptionAvailable()) { try { const s = safeStorage.decryptString(buf); if (s) return s; } catch (e) {} }
      const plain = buf.toString('utf8').trim();
      if (plain && /^[\x20-\x7E]+$/.test(plain)) return plain;
    } catch (e) {}
  }
  try { const keytar = require('keytar'); return keytar.getPassword('ProjectManager', 'cloud').then((v) => v || ''); } catch (e) {}
  return '';
}
async function setSecret(v) {
  const p = secretPaths()[0];
  try {
    if (!v) { secretPaths().forEach((f) => { try { fs.unlinkSync(f); } catch (e) {} }); return; }
    const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(String(v)) : Buffer.from(String(v), 'utf8');
    fs.writeFileSync(p, buf);
  } catch (e) { console.log('secret:', e.message); }
}
function makeStorage(s, sec) { return createWebDAV({ user: s.sync_user, pass: sec, root: s.sync_root || 'ProjectManager' }); }

function basaDir() { return path.join(app.getPath('userData'), 'basa'); }
function basaDriver() {
  if (!basaDb) throw new Error('База проектов не загружена — нажмите «Обновить»');
  return {
    async all(sql, p) { return basaDb.prepare(sql).all(p || []); },
    async run(sql, p) { return basaDb.prepare(sql).run(p || []); },
    async exec(sql) { return basaDb.exec(sql); }
  };
}
async function basaOpts() {
  const s = await api('settings.get');
  const sec = await getSecret();
  if (!s.sync_user || !sec) throw new Error('Заполните логин и пароль внешнего приложения в «Настройках»');
  return { dir: basaDir(), user: s.sync_user, pass: sec, root: s.basa_dir || 'BasaProject', device: s.device_name || os.hostname() };
}
async function basaRefresh() {
  const o = await basaOpts();
  const file = await basaSyncMod.ensureLocal(o);
  if (basaDb) { try { basaDb.close(); } catch (e) {} basaDb = null; }
  basaDb = new Database(file);
  basaDb.pragma('foreign_keys = OFF');
  await basaResp.ensure(basaDriver());
  const projects = await basa.listProjects(basaDriver());
  return { projects, size: fs.statSync(file).size, fetched: new Date().toISOString() };
}
async function basaSync() {
  const o = await basaOpts();
  if (basaDb) { try { basaDb.close(); } catch (e) {} basaDb = null; }
  const r = await basaSyncMod.sync(o);
  basaDb = new Database(path.join(basaDir(), 'local.db'));
  basaDb.pragma('foreign_keys = OFF');
  await basaResp.ensure(basaDriver());
  return r;
}
async function basaProject(id) { return basa.readProject(basaDriver(), id); }
async function deviceName() { try { return (await api('settings.get')).device_name || os.hostname(); } catch (e) { return os.hostname(); } }
async function basaWriteOp(kind, args) {
  const db = basaDriver();
  const pid = Number(String(args.project).replace(/^basa/, ''));
  const dev = await deviceName();
  if (kind === 'update') return basaWrite.updateWork(db, pid, Number(args.number), args.patch || {}, dev);
  if (kind === 'create') return basaWrite.createWork(db, pid, args.data || {}, dev);
  if (kind === 'parent') return basaWrite.setParent(db, pid, Number(args.number), args.parent == null || args.parent === '' ? null : Number(args.parent), dev);
  if (kind === 'links') return basaWrite.listLinks(db, pid);
  if (kind === 'link.add') return basaWrite.addLink(db, pid, Number(args.number), Number(args.depends), args.type || 'FS', Number(args.lag) || 0, dev);
  if (kind === 'link.del') return basaWrite.deleteLink(db, Number(args.id), dev);
  return basaWrite.deleteWork(db, pid, Number(args.number), dev);
}
async function basaFieldsOp(kind, args) {
  const db = basaDriver(); const dev = await deviceName();
  if (kind === 'list') return basaFields.list(db);
  if (kind === 'add') return basaFields.add(db, args || {}, dev);
  return basaFields.hide(db, args.id);
}
async function basaRespOp(kind, args) {
  const db = basaDriver(); const dev = await deviceName();
  if (kind === 'list') return basaResp.list(db);
  if (kind === 'add') return basaResp.add(db, args || {}, dev);
  if (kind === 'update') return basaResp.update(db, Number(args.id), args.patch || {}, dev);
  if (kind === 'import') return basaResp.importFromTasks(db, dev);
  return basaResp.remove(db, Number(args.id), dev);
}
async function updateInstall(info) {
  const a = updater.pickAsset((info && info.assets) || [], process.platform);
  if (!a) throw new Error('В релизе нет файла для этой системы');
  const r = await fetch(a.url);
  if (!r.ok) throw new Error('Скачивание: HTTP ' + r.status);
  const dest = path.join(app.getPath('downloads'), a.name);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  shell.openPath(dest);
  return { saved: dest, message: 'Сохранено в «Загрузки»: ' + a.name };
}

function buildMenu() {
  const tpl = [
    { label: 'Файл', submenu: [
      { label: 'Обновить окно', accelerator: 'CmdOrCtrl+R', click: () => win && win.reload() },
      { type: 'separator' },
      { label: 'Выход', accelerator: 'CmdOrCtrl+Q', role: 'quit' }
    ] },
    { label: 'Вид', submenu: [
      { label: 'Отладка', accelerator: 'CmdOrCtrl+Shift+I', click: () => win && win.webContents.toggleDevTools() },
      { label: 'Полный экран', accelerator: 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
      { type: 'separator' },
      { label: 'Крупнее', accelerator: 'CmdOrCtrl+Plus', click: () => win && win.webContents.setZoomLevel(Math.min(3, win.webContents.getZoomLevel() + 0.5)) },
      { label: 'Мельче', accelerator: 'CmdOrCtrl+-', click: () => win && win.webContents.setZoomLevel(Math.max(-3, win.webContents.getZoomLevel() - 0.5)) },
      { label: 'Сброс масштаба', click: () => win && win.webContents.setZoomLevel(0) }
    ] },
    { label: 'Справка', submenu: [
      { label: 'Репозиторий проекта', click: () => shell.openExternal('https://github.com/elistratovalexey/PROJECT') },
      { label: 'О программе', click: () => shell.openExternal('https://github.com/elistratovalexey/PROJECT/releases') }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1560, height: 940, minWidth: 1024, minHeight: 640,
    backgroundColor: '#080b11', show: false, title: 'Project Manager',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-fail-load', (e, code, desc, url) => console.log('LOAD FAIL', code, desc, url));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  await win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

app.whenReady().then(async () => {
  const file = path.join(app.getPath('userData'), 'projects.db');
  const driver = drv.open(file);
  await repo.init(driver);
  api = createApi({
    driver, version: app.getVersion(), platform: 'desktop',
    getSecret, setSecret, makeStorage,
    basaRefresh, basaSync, basaProject,
    basaWrite: basaWriteOp, basaFields: basaFieldsOp, basaResp: basaRespOp, updateInstall
  });
  ipcMain.removeHandler('pm');
  ipcMain.handle('pm', async (e, msg) => {
    const payload = (typeof msg === 'string') ? { method: msg, args: {} } : (msg || {});
    const method = payload.method || payload.name || payload.cmd;
    const args = payload.args || payload.payload || payload.data || {};
    try {
      const data = await api(method, args);
      if (method === 'settings.set') await autoSync();
      return { ok: true, data };
    } catch (err) {
      console.log('IPC FAIL:', String(method), err && err.message);
      return { ok: false, error: (err && err.message) || String(err), method: String(method) };
    }
  });
  buildMenu();
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });