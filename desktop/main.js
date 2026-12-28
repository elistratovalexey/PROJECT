const { app, BrowserWindow, ipcMain, safeStorage, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const drv = require('./core/driver-node');
const { createApi } = require('./core/api');
const { createWebDAV } = require('./core/webdav');
const repo = require('./core/repo');
const zlib = require('zlib');
const Database = require('better-sqlite3');
const basa = require('./core/basa');
const basaWrite = require('./core/basa-write');
const basaSyncMod = require('./core/basa-sync');
const basaFields = require('./core/basa-fields');
const updater = require('./core/updater');
let basaDb = null;
function basaDriver() {
  if (!basaDb) throw new Error('База проектов не загружена — нажмите «Обновить из облака»');
  return { async all(sql, p) { return basaDb.prepare(sql).all(p || []); }, async run(sql, p) { return basaDb.prepare(sql).run(p || []); }, async exec(sql) { return basaDb.exec(sql); } };
}
function basaDir() { return path.join(app.getPath('userData'), 'basa'); }
async function basaOpts() {
  const s = await api('settings.get'); const sec = getSecret();
  if (!s.sync_user || !sec) throw new Error('Заполните логин и пароль облака в настройках');
  return { dir: basaDir(), user: s.sync_user, pass: sec, root: s.basa_dir || 'BasaProject', device: s.device_name || require('os').hostname() };
}
async function basaRefresh() {
  const o = await basaOpts();
  const file = await basaSyncMod.ensureLocal(o);
  if (basaDb) { basaDb.close(); basaDb = null; }
  basaDb = new Database(file);
  const projects = await basa.listProjects(basaDriver());
  return { projects, size: fs.statSync(file).size, fetched: new Date().toISOString() };
}
async function basaSync() {
  const o = await basaOpts();
  if (basaDb) { basaDb.close(); basaDb = null; }
  const r = await basaSyncMod.sync(o);
  basaDb = new Database(path.join(basaDir(), 'local.db'));
  return r;
}
async function basaProject(id) { return basa.readProject(basaDriver(), id); }
async function basaWriteOp(kind, args) {
  const drv = basaDriver();
  const pid = Number(String(args.project).replace(/^basa/, ''));
  const dev = (await api('settings.get')).device_name || 'ProjectManager';
  if (kind === 'update') return basaWrite.updateWork(drv, pid, Number(args.number), args.patch || {}, dev);
  return basaWrite.deleteWork(drv, pid, Number(args.number), dev);
}
async function basaFieldsOp(kind, args) {
  const drv = basaDriver();
  const dev = (await api('settings.get')).device_name || 'ProjectManager';
  if (kind === 'list') return basaFields.list(drv);
  if (kind === 'add') return basaFields.add(drv, args || {}, dev);
  return basaFields.hide(drv, args.id);
}
async function updateInstall(info) {
  const a = updater.pickAsset(info.assets || [], process.platform);
  if (!a) throw new Error('В релизе нет файла для этой системы');
  const r = await fetch(a.url);
  if (!r.ok) throw new Error('Скачивание: HTTP ' + r.status);
  const dest = path.join(app.getPath('downloads'), a.name);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  shell.openPath(dest);
  return { saved: dest, message: 'Сохранено в «Загрузки»: ' + a.name + '. Закройте программу и завершите установку.' };
}

let win, api, driver, timer;
const secretFile = () => path.join(app.getPath('userData'), 'secret.bin');
function getSecret() {
  try {
    const raw = fs.readFileSync(secretFile());
    if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(raw);
    return Buffer.from(raw.toString('utf8'), 'base64').toString('utf8');
  } catch (e) { return ''; }
}
function setSecret(v) {
  const p = secretFile();
  if (!v) { try { fs.unlinkSync(p); } catch (e) {} return; }
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(p, safeStorage.encryptString(v));
  else fs.writeFileSync(p, Buffer.from(v, 'utf8').toString('base64'), 'utf8');
}
function folderStore(root) {
  if (!root) throw new Error('Не указана папка синхронизации');
  const ops = path.join(root, 'ops');
  return {
    async ensure() { fs.mkdirSync(ops, { recursive: true }); },
    async check() { fs.mkdirSync(ops, { recursive: true }); return true; },
    async list() { return fs.existsSync(ops) ? fs.readdirSync(ops).filter((f) => f.endsWith('.jsonl')).map((f) => 'ops/' + f) : []; },
    async get(n) { const p = path.join(root, n); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; },
    async put(n, t) { const p = path.join(root, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t, 'utf8'); }
  };
}
async function makeStorage(s, secret) {
  if (s.sync_mode === 'webdav') {
    if (!s.sync_user || !secret) throw new Error('Заполните логин и пароль внешнего приложения');
    return createWebDAV({ user: s.sync_user, pass: secret, root: s.sync_root || 'ProjectManager' });
  }
  if (s.sync_mode === 'folder') return folderStore(s.sync_folder);
  throw new Error('Синхронизация выключена');
}
async function autoSync() {
  const s = await api('settings.get');
  const min = Number(s.sync_interval) || 0;
  if (timer) clearInterval(timer);
  if (s.sync_mode !== 'off' && min > 0) {
    timer = setInterval(async () => {
      try { const r = await api('sync.now'); if (win) win.webContents.send('pm:sync', r); }
      catch (e) { console.log('sync:', e.message); }
    }, min * 60000);
  }
}
app.whenReady().then(async () => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  driver = drv.open(path.join(app.getPath('userData'), 'projects.db'));
  await repo.init(driver);
  api = createApi({ driver, version: app.getVersion(), platform: 'desktop', getSecret, setSecret, makeStorage, basaRefresh, basaProject, updateInstall, basaWrite: basaWriteOp, basaSync, basaFields: basaFieldsOp });
  ipcMain.handle('pm', async (e, msg) => {
    try {
      const data = await api(msg.method, msg.args);
      if (msg.method === 'settings.set') await autoSync();
      return { ok: true, data };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  win = new BrowserWindow({
    width: 1440, height: 920, title: 'Project Manager',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.on('did-fail-load', (e, code, desc, url) => console.log('LOAD FAIL', code, desc, url));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Файл', submenu: [
      { label: 'Синхронизировать сейчас', accelerator: 'CmdOrCtrl+S', click: async () => { try { const r = await api('sync.now'); win.webContents.send('pm:sync', r); } catch (e) { win.webContents.send('pm:error', e.message); } } },
      { label: 'Настройки синхронизации', accelerator: 'CmdOrCtrl+,', click: () => win.webContents.send('pm:tab', 'settings') },
      { type: 'separator' }, { role: 'quit', label: 'Выход' } ] },
    { label: 'Вид', submenu: [ { role: 'reload', label: 'Обновить' }, { role: 'toggleDevTools', label: 'Отладка' }, { role: 'togglefullscreen', label: 'Во весь экран' } ] },
    { label: 'Справка', submenu: [ { label: 'Релизы и обновления', click: () => shell.openExternal('https://github.com/elistratovalexey/PROJECT/releases') } ] }
  ]));
  await autoSync();
});
app.on('window-all-closed', () => { if (timer) clearInterval(timer); if (driver) driver.close(); app.quit(); });
