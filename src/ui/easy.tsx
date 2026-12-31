import { useState } from 'react';
import { Languages, Mic, Volume2 } from 'lucide-react';
import { lang, setLang, type Lang } from '../lang';
import { canListen, listen, say } from '../lib/voice';
import { toast } from './kit';

/** Reads the text aloud, for people who do not read easily */
export const Listen = ({ text, className = '' }: { text: string; className?: string }) => <button type="button" aria-label="শুনুন" className={`grid size-12 shrink-0 place-items-center rounded-full bg-card text-brand-ink shadow-sm active:scale-95 ${className}`}
  onClick={async () => { if (!(await say(text))) toast('এই ফোনে বাংলা কণ্ঠ নেই', 'আমি > বাংলা কণ্ঠ নামান', '/me', true); }}><Volume2 className="size-6" /></button>;

/** Speak instead of typing */
export function MicButton({ prompt, onText, className = '' }: { prompt: string; onText: (t: string) => void; className?: string }) {
  const [on, set] = useState(false); if (!canListen) return null;
  return <button type="button" aria-label="মুখে বলুন" disabled={on} className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? 'animate-pulse bg-brand-btn text-white' : 'text-brand-ink'} ${className}`}
    onClick={async () => { set(true); try { const t = (await listen(prompt)).trim(); if (t) onText(t); } catch (e) { toast((e as Error).message, '', undefined, true); } finally { set(false); } }}><Mic className="size-6" /></button>;
}

const names: [Lang, string][] = [['bn', 'বাংলা'], ['en', 'English']]; // bn-only
export const LangPick = () => <div className="grid grid-cols-2 gap-2">{names.map(([v, t]) => <button key={v} lang={v} aria-pressed={lang === v} className={`btn btn-sm ${lang === v ? 'btn-on' : 'btn-line'}`} onClick={() => setLang(v)}>{t}</button>)}</div>;
/** One tap to the other language, for pages before the login */
export const LangChip = ({ className = '' }: { className?: string }) => { const [v, t] = names.find(([x]) => x !== lang)!; return <button type="button" lang={v} onClick={() => setLang(v)} className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold ${className}`}><Languages className="size-5" />{t}</button>; };
