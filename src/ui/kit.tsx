import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Loader2, Minus, Phone, Plus, ShoppingBag, X } from 'lucide-react';
import { uploadPhoto } from '../lib/api';
import { bd, bdText, bn } from '../lib/format';

/* ---- toasts and questions, callable from anywhere ---- */
type Toast = { id: number; title: string; body: string; to?: string; bad?: boolean };
type Ask = { title: string; body?: string; yes: string; bad?: boolean; reasons?: string[]; done: (v: string | null) => void };
let toasts: Toast[] = [], ask: Ask | null = null, snap: { toasts: Toast[]; ask: Ask | null } = { toasts, ask }, seq = 0;
const subs = new Set<() => void>();
const push = () => { snap = { toasts, ask }; subs.forEach((f) => f()); };
export function toast(title: string, body = '', to?: string, bad = false) {
  const id = ++seq; // A plain "done" replaces the one before it. News stays a little longer.
  toasts = [...toasts.filter((t) => t.title !== title && t.body), { id, title, body, to, bad }].slice(-2); push();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); push(); }, body || bad ? 5000 : 2200);
}
const open = (a: Omit<Ask, 'done'>) => new Promise<string | null>((r) => { ask = { ...a, done: (v) => { ask = null; push(); r(v); } }; push(); });
export const confirm = async (title: string, body = '', yes = 'হ্যাঁ', bad = false) => (await open({ title, body, yes, bad })) !== null;
export const askReason = (title: string, reasons: string[], yes: string, body = '') => open({ title, body, yes, bad: true, reasons });

const closers: (() => void)[] = [];
export const closeTop = () => { const f = closers.at(-1); f?.(); return !!f; };

export function Host() {
  const s = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => snap);
  const go = useNavigate();
  return <>
    {s.ask && <AskSheet a={s.ask} />}
    <div aria-live="polite" className="fixed inset-x-0 top-0 z-[60] mx-auto flex max-w-md flex-col gap-2 px-3 pt-16 safe-m pointer-events-none">
      {s.toasts.map((t) => (
        <button key={t.id} onClick={() => { toasts = toasts.filter((x) => x.id !== t.id); push(); if (t.to) go(t.to); }}
          className={`sheet pointer-events-auto rounded-xl px-4 py-3 text-left shadow-lg ${t.bad ? 'bg-bad-soft text-bad' : 'bg-[#1e293b] text-white dark:bg-white dark:text-[#1e293b]'}`}>
          <b className="block">{bdText(t.title)}</b>{t.body && <span className="text-[.95rem] opacity-90">{bdText(t.body)}</span>}
        </button>))}
    </div>
  </>;
}
function AskSheet({ a }: { a: Ask }) {
  const [v, set] = useState('');
  return (
    <Sheet title={a.title} onClose={() => a.done(null)}>
      {a.body && <p className="mb-4 text-muted">{a.body}</p>}
      {a.reasons && <>
        <div className="mb-3 flex flex-wrap gap-2">{a.reasons.map((r) => <button key={r} onClick={() => set(r)} className={`chip min-h-10 border ${v === r ? 'border-brand-btn bg-brand-btn text-white' : 'border-line'}`}>{r}</button>)}</div>
        <Field label="কারণ"><input className="input" value={v} onChange={(e) => set(e.target.value)} maxLength={200} /></Field>
      </>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button className="btn btn-line" onClick={() => a.done(null)}>না, থাক</button>
        <button className={`btn ${a.bad ? 'btn-bad' : 'btn-main'}`} disabled={!!a.reasons && v.trim().length < 2} onClick={() => a.done(v.trim())}>{a.yes}</button>
      </div>
    </Sheet>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const close = useRef(onClose); close.current = onClose;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = () => close.current(); closers.push(f);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && closers.at(-1) === f && f();
    const back = document.activeElement as HTMLElement | null;
    addEventListener('keydown', k); box.current?.focus();
    return () => { closers.splice(closers.indexOf(f), 1); removeEventListener('keydown', k); back?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className={`sheet max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-card p-5 outline-none safe-b sm:rounded-3xl ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-3 flex items-start justify-between gap-3"><h2 className="pt-1 text-xl">{title}</h2>
          <button aria-label="বন্ধ করুন" onClick={onClose} className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted"><X /></button></div>
        {children}
      </div>
    </div>
  );
}

/* ---- small parts ---- */
export const Spin = ({ className = '' }) => <Loader2 className={`animate-spin ${className}`} aria-label="লোড হচ্ছে" />;
export const Loading = () => <div className="grid place-items-center py-16 text-brand-ink"><Spin className="size-8" /></div>;
export function Go({ busy, children, className = 'btn-main', ...p }: { busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} disabled={busy || p.disabled} className={`btn ${className}`}>{busy && <Spin className="size-5" />}{children}</button>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block font-semibold">{label}</span>{children}{hint && <span className="mt-1 block text-[.95rem] text-muted">{hint}</span>}</label>;
}
export function Switch({ on, set, label, disabled, guide }: { guide?: string; on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button role="switch" data-guide={guide} aria-checked={on} aria-label={label} disabled={disabled} onClick={() => set(!on)}
    className={`relative h-9 w-16 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-[#17a673]' : 'bg-muted/50'}`}>
    <span className={`absolute left-1 top-1 size-7 rounded-full bg-white transition-transform ${on ? 'translate-x-7' : ''}`} /></button>;
}
export function Photo({ src, alt, className = '', round }: { src: string | null | undefined; alt: string; className?: string; round?: boolean }) {
  const [bad, setBad] = useState(''); const r = round ? 'rounded-full' : 'rounded-xl';
  if (src && bad !== src) return <img src={src} alt={alt} loading="lazy" onError={() => setBad(src)} className={`${r} bg-brand-soft object-cover ${className}`} />;
  return <span role="img" aria-label={alt} className={`${r} grid shrink-0 place-items-center bg-brand-soft font-bold text-brand-ink ${className}`}>{round ? alt.trim().slice(0, 1) : <ShoppingBag className="size-1/3 opacity-50" />}</span>;
}
export function PickPhoto({ src, uid, onDone, round, label }: { src: string | null; uid: string; onDone: (url: string) => void | Promise<void>; round?: boolean; label: string }) {
  const [busy, set] = useState(false);
  return <label className="relative inline-block cursor-pointer">
    <Photo src={src} alt={label} round={round} className="size-28 text-3xl" />
    <span className="absolute -bottom-1 -right-1 grid size-10 place-items-center rounded-full bg-brand-btn text-white">{busy ? <Spin className="size-5" /> : <Camera className="size-5" />}</span>
    <input type="file" accept="image/*" aria-label={label} className="sr-only" disabled={busy} onChange={async (e) => {
      const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; set(true);
      try { await onDone(await uploadPhoto(f, uid)); } catch (x) { toast((x as Error).message, '', undefined, true); } finally { set(false); }
    }} />
  </label>;
}
export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <div className="mx-auto max-w-xs py-14 text-center"><div className="mx-auto mb-3 grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand-ink">{icon}</div><h3 className="text-lg">{title}</h3>{children && <div className="mt-1 text-muted">{children}</div>}</div>;
}
export function Failed({ error, retry }: { error: string; retry: () => void }) {
  return <div className="py-14 text-center"><p className="mx-auto mb-4 max-w-xs text-muted">{error}</p><button className="btn btn-line" onClick={retry}>আবার চেষ্টা করুন</button></div>;
}
export function Head({ title, back, children }: { title: string; back?: boolean; children?: ReactNode }) {
  const go = useNavigate();
  return <header className="sticky top-0 z-20 -mx-4 mb-4 bg-bg/95 px-4 safe-t"><div className="flex min-h-14 items-center gap-2">
    {back && <button aria-label="পেছনে" onClick={() => (history.state?.idx > 0 ? go(-1) : go('/'))} className="-ml-2 grid size-11 place-items-center rounded-full"><ArrowLeft /></button>}
    <h1 className="min-w-0 flex-1 truncate text-xl">{title}</h1>{children}</div></header>;
}
export function Qty({ qty, set, small }: { qty: number; set: (n: number) => void; small?: boolean }) {
  const b = `grid place-items-center rounded-lg bg-brand-btn text-white ${small ? 'size-9' : 'size-11'}`;
  return <div className="flex items-center"><button aria-label="কমান" className={b} onClick={() => set(qty - 1)}><Minus className="size-5" /></button>
    <span className="min-w-9 text-center text-lg font-bold">{bn(qty)}</span><button aria-label="বাড়ান" className={b} onClick={() => set(qty + 1)}><Plus className="size-5" /></button></div>;
}
export const Call = ({ phone, label }: { phone: string; label: string }) => <a href={'tel:' + phone} aria-label={label} className="grid size-12 shrink-0 place-items-center rounded-full bg-good-soft text-good"><Phone className="size-5" /></a>;
export function Tabs<T extends string>({ value, set, items }: { value: T; set: (v: T) => void; items: [T, string, number?][] }) {
  return <div className="no-bar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">{items.map(([v, t, n]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)}
    className={`btn btn-sm shrink-0 ${v === value ? 'btn-on' : 'btn-line'}`}>{t}{!!n && <span className="chip bg-brand-btn px-1.5 text-white">{bn(n)}</span>}</button>)}</div>;
}
/** Seconds left, counted on the phone */
export function useLeft(until: string | null) {
  const [, tick] = useState(0);
  useEffect(() => { if (!until) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [until]);
  return until ? Math.floor((+new Date(until) - Date.now()) / 1000) : 0;
}
export const mmss = (s: number) => bd(`${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`);
