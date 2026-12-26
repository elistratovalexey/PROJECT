const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const PORT = process.env.PM_PORT || 3100;
const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
const backend = path.join(root, 'backend', 'src', 'index.js');
const staticDir = path.join(root, 'frontend', 'dist');
let child, win;

function startBackend() {
  child = spawn(process.env.PM_NODE || 'node', [backend], {
    env: { ...process.env, PM_PORT: String(PORT), PM_DATA_DIR: app.getPath('userData'), PM_STATIC: staticDir },
    stdio: 'inherit'
  });
  child.on('exit', (c) => console.log('backend exit', c));
}
function waitReady(n = 60) {
  http.get(`http://127.0.0.1:${PORT}/api/version`, (r) => { r.resume(); createWindow(); })
    .on('error', () => n > 0 ? setTimeout(() => waitReady(n - 1), 500) : createWindow());
}
function createWindow() {
  win = new BrowserWindow({ width: 1440, height: 920, title: 'Project Manager', webPreferences: { contextIsolation: true } });
  win.loadURL(`http://127.0.0.1:${PORT}`);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Файл', submenu: [{ label: 'Обновить', accelerator: 'F5', click: () => win.reload() }, { role: 'quit', label: 'Выход' }] },
    { label: 'Справка', submenu: [{ label: 'Релизы и обновления', click: () => shell.openExternal('https://github.com/elistratovalexey/PROJECT/releases') }] }
  ]));
}
app.whenReady().then(() => { startBackend(); waitReady(); });
app.on('window-all-closed', () => { if (child) child.kill(); app.quit(); });
app.on('before-quit', () => { if (child) child.kill(); });
