// Makes the signed list of files for one app. The key stays outside this repository.
// node tools/release.mjs <main|admin|pc> <folder with the pages> <out folder> <key.pem> [code] [shell] [base]
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const [app, from, out, key, code, shell, base = 'https://raw.githubusercontent.com/TawhidAhmedgfx/Sodai/live/f/'] = process.argv.slice(2), pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
fs.mkdirSync(path.join(out, 'f'), { recursive: true });
const files = fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
  const f = path.join(e.parentPath, e.name), b = fs.readFileSync(f), h = crypto.createHash('sha256').update(b).digest('hex'); fs.writeFileSync(path.join(out, 'f', h), b);
  return { p: path.relative(from, f).replaceAll('\\', '/'), h, s: b.length };
}).sort((a, b) => a.p < b.p ? -1 : 1);
const list = JSON.stringify({ app, code: Number(code ?? pkg.code), version: pkg.version, shell: Number(shell ?? pkg.shell), files }), sign = crypto.sign('sha256', Buffer.from(list), fs.readFileSync(key)).toString('base64');
fs.writeFileSync(path.join(out, app + '.json'), JSON.stringify({ list, sign, base })); console.log(app, code ?? pkg.code, files.length, 'files', files.reduce((a, f) => a + f.s, 0), 'bytes');
