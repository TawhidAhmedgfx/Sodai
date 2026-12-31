// Sodai Admin for Windows: a window around the same admin pages the phone app uses. The page gets no access to the computer.
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url');
const updater = require('./updater'), HOME = 'app://sodai/index.html', TRY = process.argv.find((a) => a.startsWith('--try='))?.slice(6); // --try=file.png: open, take a picture, close

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('com.tawhidahmed.sodai.admin');
let win;

app.whenReady().then(() => {
  updater.start();
  protocol.handle('app', (r) => {
    const ROOT = updater.root(), f = path.normalize(path.join(ROOT, decodeURIComponent(new URL(r.url).pathname)));
    return f.startsWith(ROOT + path.sep) && fs.existsSync(f) ? net.fetch(pathToFileURL(f).toString()) : new Response('', { status: 404 });
  });
  const s = session.defaultSession;
  // OpenStreetMap wants to know who is asking
  s.webRequest.onBeforeSendHeaders({ urls: ['https://tile.openstreetmap.org/*'] }, (d, ok) => ok({ requestHeaders: { ...d.requestHeaders, Referer: 'https://github.com/TawhidAhmedgfx/Sodai', 'User-Agent': `SodaiAdmin/${app.getVersion()}` } }));
  s.setPermissionRequestHandler((_w, p, ok) => ok(['notifications', 'clipboard-sanitized-write', 'geolocation'].includes(p)));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1360, height: 860, minWidth: 420, minHeight: 600, show: false, backgroundColor: '#09090b', title: 'Sodai Admin', icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.webContents.setUserAgent(win.webContents.getUserAgent() + ` SodaiAdmin/${app.getVersion()}`);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url.startsWith('app://sodai/')) return; e.preventDefault(); if (/^(https|tel):/.test(url)) shell.openExternal(url); });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r'))) { win.webContents.reload(); e.preventDefault(); } });
  updater.listen(() => win, () => win.loadURL(HOME));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadURL(HOME);
  if (TRY) setTimeout(async () => { const p = await win.webContents.capturePage(); fs.writeFileSync(TRY, p.toPNG()); fs.writeFileSync(TRY + '.txt', await win.webContents.executeJavaScript('document.body.innerText + "\\n" + location.href + "\\n" + navigator.userAgent')); app.quit(); }, 12000);
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
