import { parseSync } from 'rolldown/utils';
import MagicString from 'magic-string';

/** The app is written in Bangla. This step of the build hands every Bangla text to tr(), which looks up the English one in src/lang/en.json.
    `{0}`, `{1}` stand for the values inside a text. A line with "bn-only" stays as it is: search words, digits, texts that are stored. */
const BN = /[\u0985-\u09B9\u09DC-\u09DF\u09CE]/; // letters, not digits
type N = { type: string; start: number; end: number; [k: string]: any };
export function words(code: string, id: string): { code: string; map: any; keys: string[] } | null {
  if (!BN.test(code)) return null;
  const { program, errors } = parseSync(id, code, { lang: 'tsx' }); if (errors.length) return null;
  const s = new MagicString(code), keys: string[] = [], skip = (n: N) => { const a = code.lastIndexOf('\n', n.start) + 1, b = code.indexOf('\n', n.start); return code.slice(a, b < 0 ? undefined : b).includes('bn-only'); };
  const key = (k: string) => { keys.push(k); return JSON.stringify(k); };
  const walk = (n: any, up: N | null, name: string) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((x) => walk(x, up, name)); return; }
    if (typeof n.type !== 'string') return;
    if (n.type.startsWith('TS') && !['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression'].includes(n.type)) return;
    if (n.type === 'Literal' && typeof n.value === 'string' && BN.test(n.value) && !skip(n) && !(up?.type === 'Property' && name === 'key')) {
      const c = `tr(${key(n.value)})`; s.overwrite(n.start, n.end, up?.type === 'JSXAttribute' ? `{${c}}` : c); return;
    }
    if (n.type === 'JSXText' && BN.test(n.value) && !skip(n)) {
      const [, a, t, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.value)!, keep = (w: string) => (w && !w.includes('\n') ? ' ' : '');
      const k = t.replace(/\s*\n\s*/g, ' '); s.overwrite(n.start, n.end, `{${keep(a) ? '" "' : '""'}}{tr(${key(k)})}{${keep(b) ? '" "' : '""'}}`); return;
    }
    if (n.type === 'TemplateLiteral' && n.quasis.some((q: N) => BN.test(q.value.cooked)) && up?.type !== 'TaggedTemplateExpression' && !skip(n)) {
      const k = n.quasis.map((q: N, i: number) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join(''), x: N[] = n.expressions;
      if (!x.length) { s.overwrite(n.start, n.end, `tr(${key(k)})`); return; }
      s.overwrite(n.start, x[0].start, `tr(${key(k)}, (`); x.forEach((e, i) => s.overwrite(e.end, x[i + 1]?.start ?? n.end, i + 1 < x.length ? '), (' : '))')); x.forEach((e) => walk(e, n, 'expression')); return;
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], n, k);
  };
  walk(program, null, '');
  if (!keys.length) return null;
  s.prepend(`import { tr } from '/src/lang/index.ts';`);
  return { code: s.toString(), map: s.generateMap({ hires: true, source: id }), keys };
}
