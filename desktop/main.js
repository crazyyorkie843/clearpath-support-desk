// ClearPath Support Desk — Linux desktop app. Shows the same app as the website in its own window,
// fully offline, with data stored in the app's own profile (~/.config/ClearPath Support Desk).
const { app, BrowserWindow, protocol, net, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const WEB = path.join(__dirname, 'web');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
let win;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1320, height: 880 }; } }
function saveState() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}
const isExternal = url => !url.startsWith('app://');
function openExternal(url) {
  if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
}

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1320, height: st.height || 880, minWidth: 380, minHeight: 500,
    title: 'ClearPath Support Desk',
    icon: path.join(WEB, 'icons', 'icon-512.png'),
    backgroundColor: '#f6f7f5',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: true }
  });
  win.removeMenu();
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);
  // Links and email go to the normal browser / mail app; the print window for the recovery key stays in-app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url === '') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (isExternal(url)) { openExternal(url); return { action: 'deny' }; }
    return { action: 'allow' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (isExternal(url)) { e.preventDefault(); openExternal(url); } });
  win.loadURL('app://desk/index.html');
}

ipcMain.handle('open-external', (_e, url) => openExternal(String(url)));
ipcMain.handle('choose-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder for automatic backups', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('write-file', async (_e, dir, name, text) => {
  const safe = path.basename(String(name));
  if (!/^clearpath-[\w.-]+\.json$/.test(safe)) throw new Error('Unexpected file name');
  await fs.promises.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${safe}.tmp`);
  await fs.promises.writeFile(tmp, String(text), 'utf8');
  await fs.promises.rename(tmp, path.join(dir, safe));
  return true;
});

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const { pathname } = new URL(req.url);
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
