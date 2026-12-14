// Team Desk desktop app: a window around the same Team Desk page as the
// Claude version, with records kept in Documents\team desk\data so it works
// offline. Updates come from GitHub Releases when the PC is online.
const { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor, protocol, net, nativeTheme } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const os = require('os');

const HOME = os.homedir();
const ROOT = path.join(HOME, 'Documents', 'team desk');
const DATA = path.join(ROOT, 'data');

let win = null;

// The page is served as app://teamdesk/ (not file://) so its background
// Excel reader and the PowerPoint slide backgrounds load from the app, and
// Electron can keep its scripts compiled between launches.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true } }]);
const APP_DIR = path.join(__dirname, 'app');
function serveApp() {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    const f = path.normalize(path.join(APP_DIR, decodeURIComponent(u.pathname)));
    if (!f.startsWith(APP_DIR)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
}
let pendingReload = false;
const selfWrites = new Map(); // file -> time we last wrote it

// ---------- paths ----------
function resolvePath(p) {
  p = String(p || '');
  if (p === '~') return HOME;
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(HOME, p.slice(2));
  return path.isAbsolute(p) ? path.normalize(p) : path.join(HOME, p);
}

// Every handler answers {__ok, v} or {__err, code, message} so the page gets
// errors that start with their code ("ENOENT: ..."), like the Claude version.
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { __ok: true, v: await fn(...args) }; }
    catch (err) { return { __err: true, code: err.code || 'EIO', message: err.message || String(err) }; }
  });
}
const markWrite = (f) => selfWrites.set(path.normalize(f), Date.now());

handle('fs:read', async (p, enc) => {
  const data = await fs.promises.readFile(resolvePath(p));
  return enc ? data.toString(enc) : new Uint8Array(data);
});
handle('fs:write', async (p, data, enc) => {
  const f = resolvePath(p); markWrite(f);
  await fs.promises.writeFile(f, typeof data === 'string' ? Buffer.from(data, enc || 'utf8') : Buffer.from(data));
});
handle('fs:append', async (p, data, enc) => {
  const f = resolvePath(p); markWrite(f);
  await fs.promises.appendFile(f, typeof data === 'string' ? Buffer.from(data, enc || 'utf8') : Buffer.from(data));
});
handle('fs:readdir', async (p) => (await fs.promises.readdir(resolvePath(p), { withFileTypes: true }))
  .map((d) => ({ name: d.name, isFile: d.isFile(), isDirectory: d.isDirectory(), isSymbolicLink: d.isSymbolicLink() })));
handle('fs:stat', async (p) => {
  const s = await fs.promises.stat(resolvePath(p));
  return { size: s.size, mode: s.mode, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, birthtimeMs: s.birthtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink() };
});
handle('fs:exists', async (p) => fs.existsSync(resolvePath(p)));
handle('fs:mkdir', async (p, o) => { await fs.promises.mkdir(resolvePath(p), { recursive: !!(o && o.recursive) }); });
handle('fs:rename', async (a, b) => { const t = resolvePath(b); markWrite(t); await fs.promises.rename(resolvePath(a), t); });
handle('fs:copy', async (a, b) => { const t = resolvePath(b); markWrite(t); await fs.promises.copyFile(resolvePath(a), t); });
handle('shell:show', async (p) => { shell.showItemInFolder(resolvePath(p)); });
handle('shell:open', async (p) => { const r = await shell.openPath(resolvePath(p)); if (r) throw new Error(r); });
handle('dl:save', async (name, bytes) => {
  const safe = String(name || 'file').replace(/[\\/:*?"<>|]/g, '-');
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), safe) });
  if (r.canceled || !r.filePath) return 'cancelled';
  await fs.promises.writeFile(r.filePath, Buffer.from(bytes));
  return 'saved';
});
ipcMain.on('app:version', (e) => { e.returnValue = app.getVersion(); });

// ---------- reload when the Claude version changes the records ----------
function reloadSoon() {
  if (!win) return;
  // While you are using the window, wait until you click away or stop
  // typing and clicking for 20 seconds, so nothing reloads under your hands.
  if (win.isFocused() && powerMonitor.getSystemIdleTime() < 20) { pendingReload = true; return; }
  clearTimeout(reloadSoon.t);
  reloadSoon.t = setTimeout(() => { pendingReload = false; if (win) win.webContents.reload(); }, 1500);
}
function watchData() {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.watch(DATA, { recursive: true }, (_ev, file) => {
      if (!file || /\.tmp$/.test(file)) return;
      const f = path.normalize(path.join(DATA, file));
      if (Date.now() - (selfWrites.get(f) || 0) < 4000) return; // our own save
      reloadSoon();
    });
  } catch (e) { /* watching is a nicety; the app works without it */ }
}

// ---------- updates ----------
function setupUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('error', () => {}); // offline or GitHub unreachable: try again later
  autoUpdater.on('update-downloaded', async (info) => {
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
      title: 'Team Desk update',
      message: `Team Desk ${info.version} is ready.`,
      detail: 'Restart now to use it, or it will be installed the next time you close Team Desk.'
    });
    if (r.response === 0) autoUpdater.quitAndInstall();
  });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 3 * 60 * 60 * 1000);
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1300, height: 880, minWidth: 760, minHeight: 520,
    title: 'Team Desk',
    icon: path.join(__dirname, 'app', 'icon.png'),
    autoHideMenuBar: true,
    show: false, // shown as soon as the page has drawn, so no white flash
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f161c' : '#f3f5f7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true,
      v8CacheOptions: 'bypassHeatCheck' // keep the page's code compiled between launches
    }
  });
  const show = () => { if (win && !win.isVisible()) win.show(); };
  win.once('ready-to-show', show);
  setTimeout(show, 2500); // never wait longer than this to show the window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://teamdesk/')) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); }
  });
  win.on('blur', () => { if (pendingReload) reloadSoon(); });
  win.on('closed', () => { win = null; });
  win.loadURL('app://teamdesk/index.html');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    app.setAppUserModelId('mw.tnm.teamdesk');
    serveApp();
    createWindow();
    setTimeout(watchData, 3000); // after the window is up
    setInterval(() => { if (pendingReload && win && powerMonitor.getSystemIdleTime() >= 20) reloadSoon(); }, 5000);
    setupUpdates();
  });
  app.on('window-all-closed', () => app.quit());
}
