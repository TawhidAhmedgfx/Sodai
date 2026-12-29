import { useState, type ReactNode } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { rows, sb } from '../lib/api';
import { useApp, useData } from '../lib/app';
import { bd, bn } from '../lib/format';
import { isApp } from '../lib/native';
import { isAdminApp, isPc, isWeb } from '../lib/what';
import type { Order, Release } from '../lib/types';
import { Spin } from './kit';

const mine = isPc ? 'pc' : isAdminApp ? 'admin' : 'main';
/** The newest published version of one app */
export const useRelease = (app: Release['app']) => useData(() => rows<Release | null>(sb.from('app_releases').select().eq('app', app).order('code', { ascending: false }).limit(1).maybeSingle()), [app], 30 * 60000).data ?? null;
/** Newer than this one? A website is always the newest. */
const useNew = () => { const r = useRelease(mine); return r && (isApp || isPc) && r.code > __CODE__ ? r : null; };
const Get = ({ r }: { r: Release }) => <a href={r.url} target="_blank" rel="noreferrer" className="btn btn-main w-full"><Download className="size-5" />নামিয়ে ইনস্টল করুন</a>;
const Notes = ({ r }: { r: Release }) => r.notes ? <ul className="my-3 list-disc space-y-1 pl-5 text-left">{r.notes.split('\n').filter(Boolean).map((n, i) => <li key={i}>{n}</li>)}</ul> : null;

/** Work in hand is never interrupted: the wall waits until the last running order has ended */
export function UpdateWall({ children }: { children: ReactNode }) {
  const r = useNew(), { me } = useApp();
  const busy = useData(async () => !r?.required ? null : !me || me.role === 'admin' ? 0 : (await rows<Pick<Order, 'id'>[]>(sb.from('orders').select('id').is('closed_at', null).or(`customer_id.eq.${me.id},shop_id.eq.${me.id},rider_id.eq.${me.id}`).limit(1))).length, [r?.code, r?.required, me?.id], 20000).data;
  if (!r?.required || busy !== 0) return children;
  return <div data-bar className="grid min-h-dvh place-items-center bg-bg p-6"><div className="card w-full max-w-sm p-6 text-center"><h1 className="text-2xl">নতুন ভার্সন {bd(r.version)}</h1><p className="mt-1 text-muted">চালিয়ে যেতে এটা ইনস্টল করুন। আপনার অ্যাকাউন্ট আর অর্ডার যেমন আছে তেমনই থাকবে।</p><Notes r={r} /><div className="mt-4"><Get r={r} /></div></div></div>;
}
export function UpdateBar() {
  const r = useNew(), [hide, setHide] = useState(() => Number(sessionStorage.getItem('sodai-later')));
  if (!r || hide === r.code) return null;
  return <div className="mt-2 flex items-center gap-2 rounded-xl bg-brand-btn py-1 pl-4 pr-1 text-white safe-m"><a href={r.url} target="_blank" rel="noreferrer" className="flex min-h-11 flex-1 items-center font-semibold">নতুন ভার্সন {bd(r.version)} এসেছে, নামান</a><button className="min-h-11 px-3" onClick={() => { sessionStorage.setItem('sodai-later', String(r.code)); setHide(r.code); }}>পরে</button></div>;
}
/** Settings: look for a new version now */
export function UpdateCheck() {
  const [n, setN] = useState(0), d = useData(() => rows<Release | null>(sb.from('app_releases').select().eq('app', mine).order('code', { ascending: false }).limit(1).maybeSingle()), [n]), r = d.data;
  if (isWeb) return null;
  return <div className="p-4"><div className="flex items-center gap-3"><span className="flex-1 font-medium">অ্যাপের ভার্সন {bd(__VERSION__)}</span><button className="btn btn-line btn-sm" onClick={() => setN(n + 1)}>{d.data === undefined && !d.error ? <Spin className="size-4" /> : <RefreshCw className="size-4" />}আপডেট দেখুন</button></div>
    {d.error ? <p className="mt-2 text-bad">{d.error}</p> : r && r.code > __CODE__ ? <div className="mt-3 rounded-xl bg-brand-soft p-4"><b>নতুন ভার্সন {bd(r.version)}</b><Notes r={r} /><Get r={r} /></div> : n > 0 && d.data !== undefined && <p className="mt-2 text-good">এটাই সবচেয়ে নতুন{r ? `, ${bn(r.code)} নম্বর` : ''}।</p>}</div>;
}
