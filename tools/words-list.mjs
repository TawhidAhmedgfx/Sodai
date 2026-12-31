// Lists every text of the app and says which one has no English yet. node tools/words-list.mjs [--missing]
import { build } from 'rolldown'; import fs from 'node:fs'; import path from 'node:path';
const o = await build({ input: 'tools/words.ts', platform: 'node', external: ['rolldown/utils', 'magic-string'], write: false }); fs.writeFileSync('node_modules/.words.mjs', o.output[0].code);
const { words } = await import(path.resolve('node_modules/.words.mjs')), en = fs.existsSync('src/lang/en.json') ? JSON.parse(fs.readFileSync('src/lang/en.json', 'utf8')) : {};
const all = new Map(); for (const f of fs.readdirSync('src', { recursive: true })) if (/\.tsx?$/.test(f)) for (const k of words(fs.readFileSync('src/' + f, 'utf8'), f)?.keys ?? []) all.set(k, [...(all.get(k) ?? []), f]);
const miss = [...all].filter(([k]) => !(k in en)); if (process.argv.includes('--missing')) { let last = ''; for (const [k, f] of miss) { if (f[0] !== last) console.log('## ' + (last = f[0])); console.log(k); } }
const holes = (t) => (t.match(/\{\d\}/g) ?? []).sort().join(), bad = [...all.keys()].filter((k) => en[k] && holes(k) !== holes(en[k]));
console.error(`${all.size} texts, ${miss.length} without English, ${bad.length} with a lost value`); bad.forEach((b) => console.error('  ' + b)); if (process.argv.includes('--check')) process.exit(miss.length || bad.length ? 1 : 0);
