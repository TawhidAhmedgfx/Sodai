// The same rules as Updater.java on the phone: a signed list of files, only changed ones are fetched, a version that does not open goes away again
const { app, ipcMain, net } = require('electron');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const BUILT = path.join(__dirname, 'app'), SHELL = require('./package.json').code, KEY = fs.readFileSync(path.join(__dirname, 'maker.pem'));
const home = () => path.join(app.getPath('userData'), 'pages'), note = () => path.join(home(), 'state.json');
const read = () => { try { return JSON.parse(fs.readFileSync(note(), 'utf8')); } catch { return {}; } };
const write = (s) => { fs.mkdirSync(home(), { recursive: true }); fs.writeFileSync(note(), JSON.stringify(s)); };
const dir = (code) => path.join(home(), String(code)), there = (code) => code > SHELL && fs.existsSync(path.join(dir(code), 'index.html'));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
let root = BUILT;

exports.root = () => root;
function back() { const s = read(); if (s.code) fs.rmSync(dir(s.code), { recursive: true, force: true }); const old = there(s.before) ? s.before : 0; write({ code: old, ok: !!old, bad: s.code }); root = old ? dir(old) : BUILT; }
exports.start = () => {
  const s = read(); if (!s.code) return;
  if (!there(s.code)) { fs.rmSync(home(), { recursive: true, force: true }); return; }
  root = dir(s.code); if (s.ok) return;
  s.tries = (s.tries || 0) + 1; if (s.tries > 2) back(); else write(s);
};
function files(d, at = '') { return fs.readdirSync(path.join(d, at), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(d, path.join(at, e.name)) : [path.join(at, e.name)]); }

exports.listen = (win, reload) => {
  const mine = (f) => async (e, o) => { if (e.sender !== win().webContents) throw new Error('refused'); return f(o); };
  let next = 0;
  ipcMain.handle('update:info', mine(() => ({ shell: SHELL, code: Math.max(SHELL, read().code || 0), bad: read().bad || 0 })));
  ipcMain.handle('update:ready', mine(() => { const s = read(); if (!s.code || s.ok) return; write({ code: s.code, ok: true }); for (const f of fs.readdirSync(home())) if (/^\d+/.test(f) && f !== String(s.code)) fs.rmSync(path.join(home(), f), { recursive: true, force: true }); }));
  ipcMain.handle('update:install', mine(() => { throw new Error('refused'); }));
  ipcMain.handle('update:fetch', mine(async ({ list, sign, base }) => {
    const m = JSON.parse(list), s = read();
    if (!crypto.verify('sha256', Buffer.from(list), KEY, Buffer.from(sign, 'base64')) || m.app !== 'pc' || m.code <= Math.max(SHELL, s.code || 0) || m.shell > SHELL || !base.startsWith('https://')) throw new Error('refused');
    const have = new Map(files(root).map((f) => { const b = fs.readFileSync(path.join(root, f)); return [hash(b), b]; })), all = m.files.filter((f) => !have.has(f.h)).reduce((a, f) => a + f.s, 0); let done = 0;
    const tmp = dir(m.code) + '-new'; fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(dir(m.code), { recursive: true, force: true });
    for (const f of m.files) {
      const out = path.join(tmp, f.p); if (!out.startsWith(tmp + path.sep)) throw new Error('refused');
      let b = have.get(f.h);
      if (!b) { const r = await net.fetch(base + f.h); if (!r.ok) throw new Error('network'); b = Buffer.from(await r.arrayBuffer()); if (hash(b) !== f.h) throw new Error('network'); done += f.s; win().webContents.send('update:progress', { done, all }); }
      fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, b);
    }
    fs.renameSync(tmp, dir(m.code)); write({ code: m.code, before: s.code || 0, ok: false, tries: 0 }); next = m.code;
  }));
  ipcMain.handle('update:open', mine(() => { if (!next) throw new Error('nothing'); root = dir(next); setTimeout(reload, 50); setTimeout(() => { if (!read().ok) { back(); reload(); } }, 20000); }));
};
