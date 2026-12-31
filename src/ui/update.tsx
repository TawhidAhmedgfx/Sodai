import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, CloudDownload, RefreshCw, ShieldCheck, Sparkles, WifiOff } from 'lucide-react';
import { rows, sb } from '../lib/api';
import { useApp, useData } from '../lib/app';
import { bd, bn } from '../lib/format';
import { isAdminApp, isPc, isWeb } from '../lib/what';
import { allowInstall, how, openNew, run, type How } from '../lib/update';
import type { Order, Release } from '../lib/types';
import { Bag } from './brand';
import { Go, Sheet, Spin } from './kit';

const mine = isPc ? 'pc' : isAdminApp ? 'admin' : 'main';
const newest = (app: Release['app']) => rows<Release | null>(sb.from('app_releases').select().eq('app', app).order('code', { ascending: false }).limit(1).maybeSingle());
export const useRelease = (app: Release['app']) => useData(() => newest(app), [app], 30 * 60000).data ?? null;
type New = { r: Release; way: How };
const look = async (): Promise<New | null> => { const r = await newest(mine), way = r && await how(r); return r && way ? { r, way } : null; };
const useNew = () => useData(look, [], 10 * 60000).data ?? null;

/** One update at a time, shown above everything else */
let now: New | null = null; const subs = new Set<() => void>();
const start = (n: New | null) => { if (n?.way === 'link') { window.open(n.r.url, '_blank'); return; } now = n; subs.forEach((f) => f()); };

const Notes = ({ r }: { r: Release }) => r.notes ? <ul className="space-y-2 text-left">{r.notes.split('\n').filter(Boolean).map((n, i) => <li key={i} className="flex gap-3"><span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink"><Check className="size-4" strokeWidth={3} /></span>{n}</li>)}</ul> : null;
const mb = (n: number) => bn(Math.max(0.1, Math.round(n / 104857.6) / 10));

/** The whole update on one screen: the bag fills up, then the app opens again by itself */
export function UpdateRun() {
  const n = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => now);
  return n && <Running key={n.r.code} n={n} />;
}
function Running({ n: { r, way } }: { n: New }) {
  const [p, setP] = useState({ done: 0, all: 0 }), [state, setState] = useState<'load' | 'done' | 'installing' | 'ask' | 'error'>('load'), [refused, setRefused] = useState(false);
  const go = async () => {
    setState('load');
    try {
      const x = await run(r, way, setP);
      if (x !== 'opened') { setState(x); return; }
      setState('done'); setTimeout(() => openNew().catch(() => setState('error')), 1300);
    } catch (e) { setRefused(/refused/.test((e as Error).message)); setState('error'); }
  };
  useEffect(() => { go(); }, []); // eslint-disable-line
  const full = state === 'load' ? (p.all ? Math.min(1, p.done / p.all) : 0.04) : state === 'error' ? 0 : 1, close = () => start(null);
  return <div data-bar role="dialog" aria-label="আপডেট" className="fixed inset-0 z-[80] grid place-items-center bg-brand-btn p-6 text-center text-white"><div className="w-full max-w-sm">
    <div className="relative mx-auto w-40"><Bag className="w-40 opacity-25" /><div className="absolute inset-x-0 bottom-0 overflow-hidden transition-[height] duration-300 ease-out" style={{ height: `${full * 100}%` }}><Bag className="absolute bottom-0 w-40" /></div></div>
    <div aria-live="polite" className="mt-8 min-h-44">
      {state === 'load' && <><h1 className="text-2xl">নতুন ভার্সন আসছে</h1><b className="mt-2 block text-5xl tabular-nums">{bn(Math.round(full * 100))}%</b><p className="mt-2 opacity-90">{p.all ? `${mb(p.all)} MB এর মধ্যে ${mb(p.done)} MB` : 'শুরু হচ্ছে'}</p><p className="mt-4 opacity-90">অ্যাপ বন্ধ করবেন না। একটু পরেই নিজে খুলবে।</p></>}
      {state === 'done' && <><h1 className="flex items-center justify-center gap-2 text-2xl"><Check className="size-8" strokeWidth={3} />হয়ে গেছে</h1><p className="mt-2 text-lg opacity-90">নতুন ভার্সন {bd(r.version)} খুলছে</p></>}
      {state === 'installing' && <><h1 className="text-2xl">এবার "আপডেট" চাপুন</h1><p className="mt-2 opacity-90">ফোন একটা পাতা দেখাবে, সেখানে Update বা Install চাপুন। আপনার লগইন আর তথ্য থাকবে।</p><button className="btn mt-6 w-full bg-white text-brand-btn" onClick={go}>পাতাটা আবার দেখান</button></>}
      {state === 'ask' && <><ShieldCheck className="mx-auto size-10" /><h1 className="mt-2 text-2xl">একবার অনুমতি দিন</h1><p className="mt-2 opacity-90">পরের পাতায় "Allow from this source" চালু করে ফিরে আসুন। এটা একবারই লাগবে।</p><button className="btn mt-6 w-full bg-white text-brand-btn" onClick={async () => { await allowInstall(); go(); }}>অনুমতির পাতা খুলুন</button></>}
      {state === 'error' && <><WifiOff className="mx-auto size-10" /><h1 className="mt-2 text-2xl">আপডেট হয়নি</h1><p className="mt-2 opacity-90">{refused ? 'ফাইলটা ঠিক মনে হয়নি, তাই নেওয়া হয়নি। অ্যাপ আগের মতোই চলবে।' : 'ইন্টারনেট দেখে আবার চেষ্টা করুন। অ্যাপ আগের মতোই আছে।'}</p>{!refused && <button className="btn mt-6 w-full bg-white text-brand-btn" onClick={go}>আবার চেষ্টা করুন</button>}</>}
      {state !== 'load' && state !== 'done' && <button className="mt-3 min-h-11 w-full font-semibold" onClick={close}>পরে</button>}
    </div></div></div>;
}

const Big = ({ n }: { n: New }) => <Go className="btn-main w-full" onClick={() => start(n)}><CloudDownload className="size-5" />এখনই আপডেট করুন</Go>;
const size = ({ r, way }: New) => way === 'pages' ? 'কয়েক সেকেন্ড লাগবে। কিছু ইনস্টল করতে হবে না।' : `${mb(r.size ?? 5e6)} MB নামবে। আপনার লগইন আর তথ্য থাকবে।`;

/** Work in hand is never interrupted: the wall waits until the last running order has ended */
export function UpdateWall({ children }: { children: ReactNode }) {
  const n = useNew(), { me } = useApp(), r = n?.r, [later, setLater] = useState(() => Number(sessionStorage.getItem('sodai-later')));
  const busy = useData(async () => !r?.required ? null : !me || me.role === 'admin' ? 0 : (await rows<Pick<Order, 'id'>[]>(sb.from('orders').select('id').is('closed_at', null).or(`customer_id.eq.${me.id},shop_id.eq.${me.id},rider_id.eq.${me.id}`).limit(1))).length, [r?.code, r?.required, me?.id], 20000).data;
  if (n && r?.required && busy === 0) return <><UpdateRun /><div data-bar className="grid min-h-dvh place-items-center bg-bg p-6"><div className="card w-full max-w-sm p-6 text-center"><h1 className="text-2xl">নতুন ভার্সন {bd(r.version)}</h1><p className="mb-4 mt-1 text-muted">চালিয়ে যেতে আপডেট করুন। আপনার অ্যাকাউন্ট আর অর্ডার যেমন আছে তেমনই থাকবে।</p><Notes r={r} /><div className="mt-5"><Big n={n} /></div></div></div></>;
  const wait = () => { sessionStorage.setItem('sodai-later', String(r!.code)); setLater(r!.code); };
  return <><UpdateRun />{children}{n && later !== n.r.code && <Sheet title="নতুন আপডেট এসেছে" onClose={wait}><div className="mb-5 flex items-center gap-4 rounded-2xl bg-brand-btn p-4 text-white"><Bag className="w-14 shrink-0" /><div><b className="block text-xl">ভার্সন {bd(n.r.version)}</b><span className="opacity-90">{size(n)}</span></div></div>
    {n.r.notes && <><h3 className="mb-3 flex items-center gap-2"><Sparkles className="size-5 text-brand-ink" />কী কী নতুন</h3><Notes r={n.r} /></>}<div className="mt-6"><Big n={n} /><button className="mt-2 min-h-11 w-full font-semibold text-muted" onClick={wait}>পরে করব</button></div></Sheet>}</>;
}
/** Stays on the home page after "later" */
export function UpdateBar() {
  const n = useNew(); if (!n) return null;
  return <button className="mt-2 flex min-h-13 w-full items-center gap-3 rounded-xl bg-brand-btn px-4 text-left font-semibold text-white safe-m" onClick={() => start(n)}><CloudDownload className="size-5 shrink-0" /><span className="flex-1">{`নতুন ভার্সন ${bd(n.r.version)} এসেছে`}</span><span className="rounded-lg bg-white px-3 py-1 text-brand-btn">আপডেট</span></button>;
}
/** Settings: look for a new version now */
export function UpdateCheck() {
  const [t, setT] = useState(0), d = useData(look, [t]), n = d.data;
  if (isWeb) return null;
  return <div className="p-4"><div className="flex items-center gap-3"><span className="flex-1 font-medium">অ্যাপের ভার্সন {bd(__VERSION__)}</span><button className="btn btn-line btn-sm" onClick={() => setT(t + 1)}>{d.data === undefined && !d.error ? <Spin className="size-4" /> : <RefreshCw className="size-4" />}আপডেট দেখুন</button></div>
    {d.error ? <p className="mt-2 text-bad">{d.error}</p> : n ? <div className="mt-3 rounded-xl bg-brand-soft p-4"><b className="mb-3 block">নতুন ভার্সন {bd(n.r.version)}</b><Notes r={n.r} /><div className="mt-4"><Big n={n} /></div></div> : t > 0 && n !== undefined && <p className="mt-2 text-good">এটাই সবচেয়ে নতুন।</p>}</div>;
}
