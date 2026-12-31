import { useState } from 'react';
import { ArrowRightLeft, Check } from 'lucide-react';
import { tx } from '../lang';
import { rpc } from '../lib/api';
import { useAct, useApp } from '../lib/app';
import { bn, digits, tk } from '../lib/format';
import type { OrderFull } from '../lib/types';
import { confirm, Field, Go, mmss, Sheet, useLeft } from './kit';

type Side = 'seller' | 'customer';
const left = (o: OrderFull, s: Side) => 2 - o.offers.filter((f) => f.side === s).length;

/** Name a price: quick steps from the present one, or a number of your own */
function Ask({ title, from, up, yes, busy, send, close }: { title: string; from: number; up: boolean; yes: string; busy: boolean; send: (n: number) => void; close: () => void }) {
  const [n, setN] = useState(''), steps = (up ? [5, 10, 20] : [-5, -10]).map((d) => from + d).filter((x) => x >= 5);
  return <Sheet title={title} onClose={close}><p className="mb-3 text-muted">এখন ভাড়া {tk(from)}</p><div className="mb-4 grid grid-cols-3 gap-2">{steps.map((x) => <button key={x} aria-pressed={n === String(x)} className={`btn ${n === String(x) ? 'btn-on' : 'btn-line'}`} onClick={() => setN(String(x))}>{tk(x)}</button>)}</div>
    <Field label="অন্য দাম"><input className="input text-center text-2xl" inputMode="numeric" value={n && bn(Number(n))} onChange={(e) => setN(digits(e.target.value).slice(0, 4))} /></Field>
    <Go busy={busy} className="btn-main mt-4 w-full" disabled={Number(n) < 5 || Number(n) === from} onClick={() => send(Number(n))}>{n ? `${tk(Number(n))} ${yes}` : yes}</Go></Sheet>;
}

/** Small link that opens the bargaining, while there are tries left */
export function FareStart({ o, role }: { o: OrderFull; role: Side }) {
  const [open, setOpen] = useState(false), { act, busy } = useAct();
  if (left(o, role) < 1 || o.paid_at || o.payment?.status === 'pending') return null;
  return <><button className="flex items-center gap-2 py-2 font-semibold text-brand-ink" onClick={() => setOpen(true)}><ArrowRightLeft className="size-5" />{role === 'seller' ? 'ভাড়া বদলান' : 'ভাড়া নিয়ে কথা বলুন'}</button>
    {open && <Ask title={role === 'seller' ? 'নতুন ভাড়া' : 'আপনি কত দিতে চান?'} from={o.fare} up={role === 'seller'} yes={role === 'seller' ? 'চাইছি' : 'দিতে চাই'} busy={busy} close={() => setOpen(false)} send={async (n) => { await act(() => rpc('propose_fare', { o: o.id, p_amount: n }), 'জানানো হয়েছে'); setOpen(false); }} />}</>;
}

/** The open question about the fare, with the buttons this person has */
export function Fare({ o, role }: { o: OrderFull; role: string }) {
  const { act, busy } = useAct(), [open, setOpen] = useState(false), s = useLeft(o.fare_until), late = s < 0, mine = o.fare_by === role, side = role as Side;
  const both = <div className="grid grid-cols-2 gap-3 text-center">{([['দোকান', o.fare_by === 'seller' ? o.fare_ask! : [...o.offers].reverse().find((f) => f.side === 'seller')?.amount ?? o.fare], ['কাস্টমার', o.fare_by === 'customer' ? o.fare_ask! : [...o.offers].reverse().find((f) => f.side === 'customer')?.amount ?? o.fare]] as const).map(([t, n]) => <div key={t} className="rounded-xl bg-card px-3 py-2"><span className="text-muted">{t} বলছে</span><b className="block text-2xl">{tk(n)}</b></div>)}</div>;
  const answer = (yes: boolean, done: string) => act(() => rpc('answer_fare', { o: o.id, p_yes: yes }), done);
  return <section aria-label="ভাড়া ঠিক করা" className="space-y-3 rounded-2xl bg-warn-soft p-4"><div className="flex items-center justify-between gap-3"><h2 className="text-lg">{mine ? 'উত্তরের অপেক্ষা' : 'ভাড়া ঠিক করুন'}</h2><b className="text-xl tabular-nums">{late ? 'সময় শেষ' : mmss(s)}</b></div>
    {both}{o.fare_reason && <p><b>কারণ:</b> {tx(o.fare_reason)}</p>}
    {role === 'rider' ? (o.fare_by === 'customer' ? (o.fare_rider_ok ? <p className="flex items-center gap-2 font-semibold text-good"><Check />আপনি রাজি। দোকানের উত্তরের অপেক্ষা</p> : <Go busy={busy} className="btn-main w-full" onClick={() => answer(true, 'দোকানকে জানানো হয়েছে')}>{tk(o.fare_ask!)} ভাড়ায় আমি রাজি</Go>) : <p>কাস্টমার রাজি হলে ভাড়া {tk(o.fare_ask!)} হবে।</p>)
      : role === 'admin' ? null
      : mine ? <button disabled={busy} className="py-1 font-semibold text-brand-ink" onClick={() => answer(false, 'ভাড়া আগের মতোই')}>থাক, আগের ভাড়া {tk(o.fare)} ই ঠিক আছে</button>
      : <>{role === 'seller' && o.rider && o.fare_ask! < o.fare && <p className={o.fare_rider_ok ? 'font-semibold text-good' : ''}>{o.fare_rider_ok ? 'রাইডার এই ভাড়ায় রাজি।' : 'রাইডার রাজি হলে তারপর ঠিক করতে পারবেন।'}</p>}
        <Go data-guide="fare-yes" busy={busy} className="btn-main w-full" disabled={role === 'seller' && !!o.rider && o.fare_ask! < o.fare && !o.fare_rider_ok} onClick={() => answer(true, 'ভাড়া ঠিক হয়েছে')}>{tk(o.fare_ask!)} ভাড়ায় রাজি</Go>
        <div className="grid grid-cols-2 gap-3">{left(o, side) > 0 && !late ? <button className="btn btn-line" onClick={() => setOpen(true)}>অন্য দাম বলি</button> : <span className="self-center text-muted">{late ? 'আর দর করা যাবে না' : 'আর দাম বলা যাবে না'}</span>}
          {role === 'seller' ? <Go busy={busy} className="btn-line" onClick={() => answer(false, 'ভাড়া আগের মতোই')}>না, {tk(o.fare)} ই</Go> : <Go busy={busy} className="btn-bad" onClick={async () => { if (await confirm('অর্ডার বাতিল হবে', 'ভাড়ায় মিল না হলে বাতিল করতে কোনো টাকা লাগে না।', 'বাতিল করুন', true)) answer(false, 'অর্ডার বাতিল হয়েছে'); }}>বাতিল করুন</Go>}</div></>}
    {open && <Ask title={role === 'seller' ? 'আপনি কত চান?' : 'আপনি কত দিতে চান?'} from={o.fare_ask!} up={role === 'seller'} yes={role === 'seller' ? 'চাইছি' : 'দিতে চাই'} busy={busy} close={() => setOpen(false)} send={async (n) => { await act(() => rpc('propose_fare', { o: o.id, p_amount: n }), 'জানানো হয়েছে'); setOpen(false); }} />}
  </section>;
}

/** While accepting: leave the fare, or ask more for heavy goods or a rider's bonus */
export function FarePick({ o, value, set }: { o: OrderFull; value: { fare: number; reason: string } | null; set: (v: { fare: number; reason: string } | null) => void }) {
  const { settings } = useApp(), [open, setOpen] = useState(false);
  const picks = [...settings.fare_tiers.map((t) => ({ fare: o.fare + t.add, reason: tx(t.name) })), { fare: o.fare + 5, reason: 'রাইডারের বাড়তি' }, { fare: o.fare + 10, reason: 'রাইডারের বাড়তি ' }];
  const chip = (on: boolean, text: string, f: () => void) => <button key={text} type="button" aria-pressed={on} className={`btn btn-sm ${on ? 'btn-on' : 'btn-line'}`} onClick={f}>{text}</button>;
  return <div><p className="mb-2 font-semibold">রিকশা ভাড়া {tk(value?.fare ?? o.fare)}</p><div className="flex flex-wrap gap-2">{chip(!value, `ঠিক আছে, ${tk(o.fare)}`, () => set(null))}{picks.map((p) => chip(value?.reason === p.reason, `${p.reason.trim()} +${bn(p.fare - o.fare)}`, () => set(p)))}{chip(value?.reason === 'দোকান ঠিক করেছে', 'অন্য', () => setOpen(true))}</div>
    {value && <p className="mt-2 text-muted">কাস্টমার রাজি হলে তবেই এই ভাড়া হবে।</p>}
    {open && <Ask title="নতুন ভাড়া" from={o.fare} up yes="চাইছি" busy={false} close={() => setOpen(false)} send={(n) => { set({ fare: n, reason: 'দোকান ঠিক করেছে' }); setOpen(false); }} />}</div>;
}
