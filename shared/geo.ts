/** Finds villages and bazars however people spell them: Bangla, Banglish or English. No network needed. */
export interface Place { id: number; name: string; name_en: string; aliases: string[]; kind: 'bazar' | 'village' | 'para' | 'landmark'; union_name: string; ward: string }

const strip = (s: string) => s.replace(/[^\p{L}\p{M}\p{N}&]+/gu, ' ').trim();
/** Letters that sound alike in Bangla become one letter */
export function normBn(s: string) {
  return strip(s.normalize('NFC').toLowerCase()).replace(/\u09bc/g, '').replace(/[\u09df]/g, 'য').replace(/[\u09dc\u09dd]/g, 'র').replace(/ঁ/g, '')
    .replace(/ী/g, 'ি').replace(/ূ/g, 'ু').replace(/ঈ/g, 'ই').replace(/ঊ/g, 'উ').replace(/ণ/g, 'ন').replace(/[শষ]/g, 'স').replace(/ঙ্গ|ঙ/g, 'ং').replace(/ৎ/g, 'ত');
}
const LAT: Record<string, string> = { ক: 'k', খ: 'k', গ: 'g', ঘ: 'g', ঙ: 'ng', চ: 'c', ছ: 'c', জ: 'j', ঝ: 'j', ঞ: 'n', ট: 't', ঠ: 't', ড: 'd', ঢ: 'd', ণ: 'n', ত: 't', থ: 't', দ: 'd', ধ: 'd', ন: 'n', প: 'p', ফ: 'p', ব: 'b', ভ: 'b', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 's', ষ: 's', স: 's', হ: 'h', '\u0982': 'ng', '\u09ce': 't', '\u09df': '', '\u09dc': 'r', '\u09dd': 'r' };
/** The consonants alone, written the same way for both scripts: দক্ষিণ, dokkhin and dakshin all give dkn */
export function sound(s: string) {
  let t = s.normalize('NFC').toLowerCase().replace(/য\u09bc/g, '').replace(/[ডঢ]\u09bc/g, 'র').replace(/ক্ষ/g, 'ক').replace(/্[যব]/g, '');
  t = [...t].map((c) => LAT[c] ?? (/[\u0980-\u09ff]/.test(c) ? '' : c)).join('');
  return t.replace(/ksh|kkh|kh|ck|q/g, 'k').replace(/gh/g, 'g').replace(/chh|ch/g, 'c').replace(/jh|z/g, 'j').replace(/th/g, 't').replace(/dh/g, 'd').replace(/ph|f/g, 'p').replace(/bh|v/g, 'b').replace(/sh/g, 's')
    .replace(/ng/g, 'n').replace(/[aeiouyw\s&]/g, '').replace(/(.)\1+/g, '$1');
}
function far(a: string, b: string, max: number) { // edit distance, gives up above max
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = r; }
  return p[b.length];
}
type Index = { p: Place; words: string[]; full: string[]; snd: string[] };
const cache = new WeakMap<Place, Index>();
function index(p: Place): Index {
  let x = cache.get(p);
  if (!x) { const names = [p.name, p.name_en, ...p.aliases].filter(Boolean), full = names.map(normBn); cache.set(p, (x = { p, full, words: [...new Set(full.flatMap((n) => n.split(' ')))], snd: [...new Set(names.flatMap((n) => [sound(n), ...strip(n).split(/\s+/).map(sound)]).filter((w) => w.length > 1))] })); }
  return x;
}
/** Lower is better, 99 = no match */
function score(x: Index, q: string, toks: string[], snd: string): number {
  if (x.full.includes(q)) return 0;
  if (x.full.some((n) => n.startsWith(q))) return 1;
  if (toks.every((t) => x.words.some((w) => w.startsWith(t)))) return 2;
  if (q.length > 2 && x.full.some((n) => n.includes(q))) return 3;
  if (snd.length > 1 && x.snd.includes(snd)) return 4;
  if (snd.length > 2 && x.snd.some((w) => w.startsWith(snd))) return 5;
  const max = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0;
  if (max && [...x.full, ...x.words].some((w) => far(w, q, max) <= max)) return 6;
  if (toks.length > 1 && toks.every((t) => { const k = sound(t); return k.length > 1 && x.snd.some((w) => w.startsWith(k)); })) return 7;
  return 99;
}
export function findPlaces<T extends Place>(all: T[], query: string, limit = 40): T[] {
  const q = normBn(query); if (!q) return all.slice(0, limit);
  const toks = q.split(' '), snd = sound(query);
  return all.map((p) => ({ p, s: score(index(p), q, toks, snd) })).filter((x) => x.s < 99)
    .sort((a, b) => a.s - b.s || +(b.p.kind === 'bazar') - +(a.p.kind === 'bazar') || a.p.name.length - b.p.name.length).slice(0, limit).map((x) => x.p);
}
