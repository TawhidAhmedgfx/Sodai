import app from './en.json';
import server from './server.json';

/** The app is written in Bangla. The build hands every Bangla text to tr() (tools/words.ts). A change of language opens the page again. */
export type Lang = 'bn' | 'en';
export const lang: Lang = localStorage.getItem('sodai-lang') === 'en' ? 'en' : 'bn', isEn = lang === 'en';
document.documentElement.lang = lang;
export const setLang = (l: Lang) => { if (l === lang) return; localStorage.setItem('sodai-lang', l); location.reload(); };

const words = app as Record<string, string>, sent = server as Record<string, string>;
const fill = (s: string, a: unknown[]) => a.length ? s.replace(/\{(\d)\}/g, (_, i) => String(a[+i] ?? '')) : s;
export const tr = (s: string, ...a: unknown[]) => fill(isEn ? words[s] ?? s : s, a);

/** Texts that come from the server: errors, news, reasons, kinds, units. They arrive in Bangla, some with values inside. */
const units: [RegExp, string][] = [[/কেজি/, 'kg'], [/গ্রাম/, 'g'], [/মিলি/, 'ml'], [/লিটার/, 'litre'], [/পিস/, 'pc'], [/হালি/, 'hali'], [/ডজন/, 'dozen'], [/প্যাকেট/, 'packet'], [/পাতা/, 'strip'], [/আঁটি/, 'bunch'], [/টি$/, ' pcs']]; // bn-only
const rx = (s: string) => new RegExp('^' + s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)') + '$', 's');
const forms = Object.entries(sent).filter(([k]) => k.includes('{0}')).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [rx(k), v] as const);
const western = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
/** Only whole known texts: kinds, vehicles, usual reasons */
export const tx = (s: string) => isEn ? sent[s.trim()] ?? words[s.trim()] ?? s : s;
export function ts(s: string): string {
  if (!isEn || !s || !/[\u0980-\u09ff]/.test(s)) return s;
  const t = s.trim(), one = sent[t] ?? words[t]; if (one) return one;
  for (const [r, v] of forms) { const m = r.exec(t); if (m) return fill(v, m.slice(1).map(ts)); }
  return s;
}
/** "১ কেজি" as "1 kg" */
export const unitText = (s: string) => isEn ? units.reduce((t, [a, b]) => t.replace(a, b), western(s)) : s;
/** The same forms for the Android service, which shows news while the page is closed */
export const forService = () => isEn ? JSON.stringify([...Object.entries(sent).filter(([k]) => !k.includes('{0}')).map(([k, v]) => [rx(k).source, v]), ...forms.map(([r, v]) => [r.source, v])]) : '';

/** What is stored stays Bangla, so that everybody can read it in his own language */
const back = new Map([...Object.entries(sent), ...Object.entries(words)].map(([k, v]) => [v, k]));
export const bnOf = (s: string) => (isEn && back.get(s)) || s;
