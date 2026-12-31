import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Bike, Check, HandCoins, House, MessageCircle, Package, Phone, Store, Users } from 'lucide-react';
import { tx, unitText } from '../lang';
import { rpc } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { bd, bn, clock, day, digits, kmText, statusText, tk, tone } from '../lib/format';
import type { ChatRole, NearRider, OrderFull } from '../lib/types';
import { Fare, FareStart, FarePick } from '../ui/fare';
import { PaidBadge, PayCustomer, PaySeller, ShowQr } from '../ui/pay';
import { Road } from '../ui/art';
import { MapView, type Pin } from '../ui/map';
import { Track } from '../ui/track';
import { askReason, Call, confirm, Empty, Failed, Field, Go, Head, Loading, mmss, Photo, Sheet, toast, useLeft } from '../ui/kit';
import { Listen } from '../ui/easy';
import { Line, reorder } from './Customer';

const sellerNo = ['পণ্য শেষ', 'দোকান বন্ধ করছি', 'এত দূরে পাঠানো যাবে না', 'দাম ভুল ছিল'];
const custNo = ['ভুলে অর্ডার করেছি', 'দেরি হচ্ছে', 'আর লাগবে না'];

/** A fresh page per order, so a choice made on one order never leaks into the next */
export default function OrderPage() { const id = Number(useParams().id); return <One key={id} id={id} />; }
function One({ id }: { id: number }) {
  const { me, settings } = useApp();
  const d = useData(() => rpc<OrderFull>('get_order', { o: id }), [id], 8000), o = d.data;
  if (!o) return <><Head title="অর্ডার" back />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  const role = me!.role, live = !o.closed_at;
  return <><Head title={`অর্ডার #${bd(o.id)}`} back><span className={`chip ${tone(o.status)}`}>{statusText[o.status]}</span></Head>
    <div className="space-y-4">
      {(live || o.status === 'delivered') && <Road o={o} />}
      <Now o={o} role={role} />
      {live && o.fare_by && <Fare o={o} role={role} />}
      {role === 'seller' && <PaySeller o={o} />}
      {role === 'seller' && <SellerWork o={o} />}{role === 'rider' && <RiderWork o={o} />}{role === 'customer' && <CustomerWork o={o} />}{role === 'admin' && <AdminWork o={o} />}
      {live && role !== 'seller' && <Track o={o} />}
      {role === 'customer' && <PayCustomer o={o} />}
      <People o={o} role={role} />
      {live && role === 'seller' && <Track o={o} />}
      <Bill o={o} role={role} />
      <Steps o={o} />
      {role !== 'admin' && settings.support_phone && <a href={'tel:' + settings.support_phone} className="btn btn-line w-full"><Phone className="size-5 text-brand-ink" />সাহায্য লাগলে ফোন করুন</a>}
    </div></>;
}

/** What this person has to do now, in one plain sentence. The speaker button reads it aloud. */
function todo(o: OrderFull, role: string): [typeof Check, string] | null {
  const total = tk(o.items_total + o.fare);
  if (o.closed_at && !(o.status === 'delivered' && !o.cash_settled_at)) return null;
  if (o.fare_by && !o.closed_at) return [HandCoins, 'আগে ভাড়া ঠিক করতে হবে। নিচে দেখুন।'];
  if (role === 'customer') return o.status === 'placed' ? [Store, 'দোকান আপনার অর্ডার দেখছে। একটু অপেক্ষা করুন।'] : o.status === 'accepted' ? [Package, 'দোকান আপনার জিনিস গোছাচ্ছে।'] : o.status === 'ready' ? [Bike, 'জিনিস রেডি। এখন রাইডার খোঁজা হচ্ছে।']
    : o.status === 'assigned' ? [Bike, 'রাইডার আপনার জিনিস আনতে দোকানে যাচ্ছে।'] : o.status === 'picked' ? [House, o.paid_at ? 'রাইডার আপনার বাড়িতে আসছে। টাকা দেওয়া হয়ে গেছে, আর দিতে হবে না।' : `রাইডার আপনার বাড়িতে আসছে। ${total} হাতে রাখুন।`] : null;
  if (role === 'seller') return o.status === 'placed' ? [Store, 'নতুন অর্ডার। জিনিস থাকলে "গ্রহণ করুন" চাপুন।'] : o.status === 'accepted' ? [Package, 'জিনিস গুছিয়ে ফেলুন। শেষ হলে "প্যাকিং শেষ, রেডি" চাপুন।'] : o.status === 'ready' ? [Bike, 'রাইডার লাগবে। "কাছের রাইডার ডাকুন" চাপুন।']
    : o.status === 'assigned' ? [HandCoins, 'রাইডারের হাতে জিনিস দিন। তারপর "রাইডারকে দিয়ে দিয়েছি" চাপুন।'] : o.status === 'picked' ? [Bike, 'জিনিস রাস্তায়। এখন আপনার কিছু করতে হবে না।'] : [HandCoins, o.collected === 'online' ? 'রাইডারকে তার ভাড়া দিয়ে নিচের বোতাম চাপুন।' : 'রাইডারের কাছ থেকে টাকা নিয়ে নিচের বোতাম চাপুন।'];
  if (role === 'rider') return ['accepted', 'assigned'].includes(o.status) ? (o.arrived_at ? [Package, o.status === 'accepted' ? 'দোকানে প্যাকিং চলছে। একটু অপেক্ষা করুন।' : 'জিনিস গুনে বুঝে নিন। দোকানদার বোতাম চাপলে রওনা হবেন।'] : [Store, 'দোকানে যান। পৌঁছে "দোকানে পৌঁছেছি" চাপুন।'])
    : o.status === 'picked' ? [House, o.paid_at ? 'কাস্টমারের বাড়ি যান। টাকা নেবেন না, শুধু ৪ সংখ্যার কোড নিন।' : `কাস্টমারের বাড়ি যান। ${total} আর ৪ সংখ্যার কোড নিন।`] : [HandCoins, o.collected === 'online' ? 'দোকান থেকে আপনার ভাড়া নিন।' : `দোকানকে ${tk(o.items_total)} দিন।`];
  return null;
}
/** The one sentence that says where things stand, with the clock that matters now */
function Now({ o, role }: { o: OrderFull; role: string }) {
  const accept = useLeft(o.status === 'placed' ? o.accept_by : null), left = useLeft(!o.closed_at && o.status !== 'placed' ? o.deliver_by : null);
  const now = todo(o, role), Icon = now?.[0];
  const say = now && Icon && <div className="flex items-center gap-3 rounded-2xl bg-brand-soft p-3"><span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-btn text-white"><Icon className="size-7" /></span><p className="min-w-0 flex-1 text-lg font-semibold leading-snug">{now[1]}</p><Listen text={now[1]} /></div>;
  if (o.closed_at) return <>{say}{o.status === 'delivered' ? <p className="rounded-xl bg-good-soft px-4 py-3 font-semibold text-good">{day(o.delivered_at!)} এ পৌঁছে গেছে</p>
    : <p className="rounded-xl bg-bad-soft px-4 py-3 text-bad"><b>{statusText[o.status]}</b>{o.close_reason && <span className="block">{tx(o.close_reason)}</span>}</p>}</>;
  const s = o.status === 'placed' ? accept : left, late = s < 0;
  const text = o.status === 'placed' ? (late ? 'সময় শেষ, একটু অপেক্ষা করুন' : role === 'seller' ? 'এর মধ্যে গ্রহণ করুন' : 'দোকান সাড়া দেওয়ার সময়') : late ? 'দেরি হয়ে গেছে' : 'এর মধ্যে পৌঁছানোর কথা';
  return <>{say}<div className={`flex items-center justify-between rounded-2xl px-5 py-2.5 ${late ? 'bg-bad-soft text-bad' : 'border border-line bg-card'}`}><span className="font-medium">{text}</span><b className="text-2xl tabular-nums">{late && o.status !== 'placed' ? '+' : ''}{late && o.status === 'placed' ? bd('0:00') : mmss(s)}</b></div></>;
}

function CustomerWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), go = useNavigate();
  const other = ['rejected', 'expired', 'cancelled'].includes(o.status);
  return <>
    {o.code && ['assigned', 'picked'].includes(o.status) && <div data-guide="code" className="mb-6 rounded-2xl bg-brand-btn p-5 text-center text-white"><p>জিনিস বুঝে পেয়ে রাইডারকে এই কোড বলুন</p><b className="mt-1 block pl-[.35em] text-5xl tracking-[.35em]">{bd(o.code)}</b></div>}
    {['accepted', 'ready', 'assigned'].includes(o.status) && !o.fare_by && <div className="card px-4 py-1"><FareStart o={o} role="customer" /></div>}
    {['placed', 'accepted'].includes(o.status) && o.fare_by !== 'seller' && <Go busy={busy} className="btn-bad w-full" onClick={async () => { const w = await askReason('অর্ডার বাতিল করবেন?', custNo, 'বাতিল করুন'); if (w) act(() => rpc('cancel_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); }}>অর্ডার বাতিল করুন</Go>}
    {o.closed_at && <div className="grid gap-3">
      {other && <Link to={'/?q=' + encodeURIComponent(o.items[0].name)} className="btn btn-main">অন্য দোকানে খুঁজুন</Link>}
      <Go busy={busy} className={other ? 'btn-line' : 'btn-main'} onClick={() => act(async () => { await reorder(o.id); go('/cart'); })}>আবার অর্ডার করুন</Go></div>}
  </>;
}

function SellerWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), { settings } = useApp(), [mins, setMins] = useState<number | null>(null), [pick, setPick] = useState(false), [ask, setAsk] = useState<{ fare: number; reason: string } | null>(null);
  const drop = async () => { const w = await askReason(o.status === 'placed' ? 'অর্ডার নেবেন না?' : 'অর্ডার বাতিল করবেন?', sellerNo, 'বাতিল করুন', 'কাস্টমার কারণটা দেখতে পাবে।'); if (w) act(() => rpc('reject_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); };
  const no = <Go busy={busy} className="btn-bad" onClick={drop}>নেব না</Go>;
  const m = mins ?? settings.delivery_minutes, waiting = useLeft(o.called_at);
  if (o.status === 'placed') return <div className="card p-4"><p className="mb-2 font-semibold">কত মিনিটে পৌঁছে দিতে পারবেন?</p><div className="mb-4 flex flex-wrap gap-2">{[...new Set([30, 45, 60, 90, settings.delivery_minutes])].sort((a, b) => a - b).map((x) => <button key={x} aria-pressed={x === m} className={`btn btn-sm ${x === m ? 'btn-on' : 'btn-line'}`} onClick={() => setMins(x)}>{bn(x)} মিনিট</button>)}</div>
    <FarePick o={o} value={ask} set={setAsk} />
    <div className="mt-4 grid grid-cols-[1fr_2fr] gap-3">{no}<Go data-guide="accept" busy={busy} onClick={() => act(() => rpc('accept_order', { o: o.id, p_minutes: m, p_fare: ask?.fare ?? null, p_reason: ask?.reason ?? null }), ask ? 'গ্রহণ করেছেন। ভাড়ার কথা কাস্টমারকে জানানো হয়েছে' : 'অর্ডার গ্রহণ করেছেন')}>গ্রহণ করুন</Go></div></div>;
  const call = <><Go data-guide={o.status === 'ready' ? 'call' : undefined} busy={busy} disabled={!!o.fare_by} className={o.status === 'ready' ? 'btn-main w-full' : 'btn-line w-full'} onClick={async () => { const n = await act(() => rpc<number>('call_riders', { o: o.id })); if (n !== undefined) toast(n ? `${bn(n)} জন রাইডার ডাক পেয়েছে` : 'এখন কোনো রাইডার ফ্রি নেই', n ? 'যে আগে ধরবে, সে আসবে' : 'কেউ অনলাইনে এলে অর্ডারটা দেখতে পাবে'); }}><Users />{o.called_at ? 'সবাইকে আবার ডাকুন' : 'কাছের রাইডার ডাকুন'}</Go>
    <button disabled={!!o.fare_by} className="w-full py-2 font-semibold text-brand-ink disabled:opacity-50" onClick={() => setPick(true)}>নিজে একজন বাছুন</button>{pick && <Riders o={o} close={() => setPick(false)} />}</>;
  const said = !o.rider && o.called_at && <p className="font-medium">{o.call_rider ? 'একজন রাইডারকে ডাকা হয়েছে' : 'কাছের সব রাইডারকে ডাকা হয়েছে'}, {mmss(waiting)} মিনিট আগে</p>;
  if (o.status === 'accepted' || o.status === 'ready' || o.status === 'assigned') return <div className="card space-y-3 p-4">
    {o.rider ? <p className="flex items-center gap-2 font-semibold text-good"><Check />{o.arrived_at ? 'রাইডার দোকানে পৌঁছেছে' : 'রাইডার ঠিক হয়েছে, আসছে'}</p> : <p className="text-muted">{o.fare_by ? 'ভাড়া ঠিক হলে রাইডাররা অর্ডারটা নিতে পারবে।' : 'অর্ডারটা রাইডারদের তালিকায় আছে। তাড়া থাকলে ডাক দিন।'}</p>}{said}
    {o.status === 'accepted' && <Go data-guide="ready" busy={busy} className="btn-main w-full" onClick={() => act(() => rpc('mark_ready', { o: o.id }), 'প্যাকিং শেষ')}><Check />প্যাকিং শেষ, রেডি</Go>}
    {o.rider && o.paid_at && <p className="rounded-xl bg-good-soft px-4 py-3 font-semibold text-good">টাকা আগেই পেয়েছেন। রাইডারকে ভাড়া {tk(o.fare)} দেবেন।</p>}
    {o.rider && (o.status === 'assigned' || o.arrived_at) && <Go data-guide="given" busy={busy} disabled={!!o.fare_by} className={o.status === 'assigned' ? 'btn-main w-full' : 'btn-line w-full'} onClick={async () => { if (await confirm(o.paid_at ? `পণ্য আর ভাড়া ${tk(o.fare)} দিয়েছেন?` : 'রাইডারকে পণ্য দিয়ে দিয়েছেন?', o.paid_at ? `কাস্টমার সব টাকা আপনাকে দিয়েছে, তাই ${o.rider!.name} এর ভাড়া ${tk(o.fare)} এখন আপনি দেবেন।` : `${o.rider!.name}, ${bn(o.items.length)} ধরনের পণ্য`, 'দিয়ে দিয়েছি')) act(() => rpc('tick_handover', { o: o.id }), 'অর্ডার রাস্তায়'); }}>রাইডারকে দিয়ে দিয়েছি</Go>}
    {!o.rider && call}
    <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line pt-2">{!o.fare_by && <FareStart o={o} role="seller" />}{o.rider ? <Change o={o} /> : <button disabled={busy} className="py-2 font-semibold text-bad" onClick={drop}>অর্ডার বাতিল</button>}</div></div>;
  if (o.status === 'delivered' && !o.cash_settled_at && o.collected === 'online') return <Go busy={busy} className="btn-main w-full" onClick={async () => { if (await confirm(`${o.rider?.name} কে ${tk(o.fare)} দিয়েছেন?`, `কাস্টমার ${tk(o.items_total + o.fare)} অনলাইনে দিয়েছে। টাকা এসেছে কিনা দেখে নিন।`, 'দিয়েছি')) act(() => rpc('confirm_cash', { o: o.id }), 'হিসাব মিলেছে'); }}>রাইডারকে ভাড়া {tk(o.fare)} দিয়েছি</Go>;
  if (o.status === 'delivered' && !o.cash_settled_at) return <Go busy={busy} className="btn-main w-full" onClick={async () => { if (await confirm(`${tk(o.items_total)} হাতে পেয়েছেন?`, `${o.rider?.name} এর কাছ থেকে টাকা গুনে নিন।`, 'পেয়েছি')) act(() => rpc('confirm_cash', { o: o.id }), 'হিসাব মিলেছে'); }}>রাইডারের কাছ থেকে {tk(o.items_total)} পেয়েছি</Go>;
  return null;
}
function Riders({ o, close }: { o: OrderFull; close: () => void }) {
  const d = useData(() => rpc<NearRider[]>('nearby_riders', { o: o.id }), [o.id], 10000), { act, busy } = useAct();
  const pins = useMemo<Pin[]>(() => [...(o.shop.lat ? [{ id: 's', lat: o.shop.lat, lng: o.shop.lng!, kind: 'shop' as const, label: o.shop.name }] : []), ...(d.data ?? []).filter((r) => (r as NearRider & { lat: number }).lat).map((r) => ({ id: r.id, ...(r as unknown as { lat: number; lng: number }), kind: 'rider' as const, label: r.name }))], [d.data, o.shop]);
  return <Sheet title="কাছের রাইডার" onClose={close}>{!d.data ? <Loading /> : !d.data.length ? <Empty icon={<Users />} title="এখন কেউ ফ্রি নেই">একটু পরে আবার দেখুন, বা সবাইকে ডাক দিয়ে রাখুন।</Empty> : <>
    {pins.length > 0 && <MapView pins={pins} className="mb-3 h-48" />}
    <div className="divide-y divide-line">{d.data.map((r) => <div key={r.id} className="flex items-center gap-3 py-3"><Photo round src={r.photo} alt={r.name} className="size-12" /><div className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="text-muted">{[tx(r.vehicle ?? ''), kmText(r.km)].filter(Boolean).join(', ')}</span></div><Go busy={busy} className="btn-main btn-sm" onClick={() => act(() => rpc('call_riders', { o: o.id, p_rider: r.id }), r.name + ' কে ডাকা হয়েছে').then(close)}>ডাকুন</Go></div>)}</div></>}</Sheet>;
}
function Change({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), { me } = useApp(), mine = me!.role === 'rider';
  return <button disabled={busy} className="py-2 font-semibold text-bad" onClick={async () => { const w = await askReason(mine ? 'কাজটি ছেড়ে দেবেন?' : 'রাইডার বদলাবেন?', mine ? ['গাড়ি নষ্ট', 'অন্য কাজ পড়েছে', 'অনেক দূর'] : ['আসতে দেরি হচ্ছে', 'ফোন ধরছে না'], mine ? 'ছেড়ে দিন' : 'বদলান', 'অর্ডারটি আবার রাইডার খোঁজার ধাপে যাবে।'); if (w) act(() => rpc('release_order', { o: o.id, p_reason: w }), mine ? 'কাজটি ছেড়ে দিয়েছেন' : 'রাইডার বাদ দেওয়া হয়েছে'); }}>{mine ? 'যেতে পারব না' : 'রাইডার বদলাতে চাই'}</button>;
}

function RiderWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), [code, setCode] = useState(''), [online, setOnline] = useState(false), said = o.payment?.status === 'pending';
  if (o.status === 'accepted' || o.status === 'assigned') return <div className="card space-y-3 p-4">{o.arrived_at ? <p className="flex items-center gap-2 font-semibold text-good"><Check />দোকানকে জানানো হয়েছে</p> : <Go data-guide="arrived" busy={busy} className="btn-main w-full" onClick={() => act(() => rpc('tick_handover', { o: o.id }), 'দোকানকে জানানো হয়েছে')}>দোকানে পৌঁছেছি</Go>}<Change o={o} /></div>;
  if (o.status !== 'picked') return null; // what is left to do stands in Now
  return <div className="card space-y-4 p-4"><PaidBadge o={o} />
    {o.paid_at ? <p className="text-center text-muted">{o.fare_given ? `আপনার ভাড়া ${tk(o.fare)} দোকান থেকে পেয়েছেন।` : `আপনার ভাড়া ${tk(o.fare)} দোকান দেবে।`}</p> : <p className="text-center text-muted">দোকানের {tk(o.items_total)}, আপনার ভাড়া {tk(o.fare)}</p>}
    {!o.paid_at && o.pay.length > 0 && <><ShowQr o={o} />{said && <p className="rounded-xl bg-warn-soft px-4 py-3">কাস্টমার অনলাইনে টাকা দিয়েছে বলেছে। দোকান মিলিয়ে দেখছে।</p>}<div className="grid grid-cols-2 gap-2">{([[false, 'নগদ পেয়েছি'], [true, 'দোকানকে অনলাইনে দিয়েছে']] as const).map(([v, t]) => <button key={t} type="button" aria-pressed={online === v} className={`btn btn-sm ${online === v ? 'btn-on' : 'btn-line'}`} onClick={() => setOnline(v)}>{t}</button>)}</div></>}
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(async () => { if (!(await rpc<boolean>('complete_delivery', { o: o.id, p_code: code, p_online: online }))) { setCode(''); throw new Error('কোড মেলেনি। কাস্টমারের অ্যাপে কোডটি দেখে নিন'); } }, 'ডেলিভারি শেষ'); }}>
      <Field label="কাস্টমারের ৪ সংখ্যার কোড"><input data-guide="customer-code" className="input text-center text-3xl tracking-[.4em]" inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(digits(e.target.value).slice(0, 4))} /></Field><Go data-guide="done" busy={busy} className="btn-main w-full" disabled={code.length !== 4}>{o.paid_at || online ? 'পৌঁছে দিয়েছি' : `${tk(o.items_total + o.fare)} নিয়েছি, পৌঁছে দিয়েছি`}</Go></form>
    <button disabled={busy} className="w-full py-2 font-semibold text-bad" onClick={async () => { const w = await askReason('ডেলিভারি দেওয়া যায়নি?', ['বাড়িতে কেউ নেই', 'ফোন ধরছে না', 'কাস্টমার নিতে চায়নি', 'ঠিকানা ভুল'], 'ফেরত নিন', 'পণ্য দোকানে ফেরত দিতে হবে।'); if (w) act(() => rpc('return_order', { o: o.id, p_reason: w }), 'পণ্য দোকানে ফেরত দিন'); }}>দেওয়া যায়নি, ফেরত নিচ্ছি</button></div>;
}
function AdminWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(); if (o.closed_at) return null;
  return <div className="grid gap-3 sm:grid-cols-2"><Go busy={busy} className="btn-bad" onClick={async () => { const w = await askReason('অর্ডার বাতিল করবেন?', ['কাস্টমার ফোনে জানিয়েছে', 'দোকানের সমস্যা', 'রাইডার পাওয়া যায়নি'], 'বাতিল করুন', 'সবাই কারণটা দেখতে পাবে।'); if (w) act(() => rpc('cancel_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); }}>অর্ডার বাতিল করুন</Go>
    {o.status === 'picked' && <Go busy={busy} className="btn-line" onClick={async () => { const w = await askReason('কোড ছাড়া শেষ করবেন?', ['কাস্টমার ফোনে নিশ্চিত করেছে'], 'শেষ করুন', 'কাস্টমার পণ্য পেয়েছে, এটা ফোনে জেনে নিন।'); if (w) act(() => rpc('admin_finish_order', { o: o.id, p_reason: w }), 'অর্ডার শেষ হয়েছে'); }}>পৌঁছে গেছে, শেষ করুন</Go>}</div>;
}

function People({ o, role }: { o: OrderFull; role: string }) {
  const talk = role !== 'admin' && (!o.closed_at || Date.now() - +new Date(o.closed_at) < 86400e3);
  const row = (who: ChatRole, photo: string | null | undefined, name: string, sub: string, phone: string) => <div className="flex items-center gap-3 p-4"><Photo round src={photo} alt={name} className="size-14 shrink-0 text-xl" /><div className="min-w-0 flex-1"><b className="block truncate text-lg">{name}</b><span className="block text-muted">{sub}</span></div>{talk && <Link to={`/order/${o.id}/chat/${who}`} aria-label={name + ' কে লিখুন'} className="relative grid size-12 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink"><MessageCircle className="size-5" />{!!o.unread[who] && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-[#c62828] px-1 text-center text-xs font-bold leading-5 text-white">{bn(o.unread[who]!)}</span>}</Link>}<Call phone={phone} label={name + ' কে ফোন করুন'} /></div>;
  return <div className="card divide-y divide-line">
    {o.rider && role !== 'rider' && row('rider', o.rider.photo, o.rider.name, `${tx(o.rider.vehicle)}, ${bd(o.rider.phone)}`, o.rider.phone)}
    {role !== 'seller' && row('seller', o.shop.photo, o.shop.name, [o.shop.address, o.shop.area].filter(Boolean).join(', '), o.shop.phone)}
    {role !== 'customer' && row('customer', o.customer_photo, o.customer_name, `${o.address}, ${o.area_name}`, o.customer_phone)}
    {o.note && <p className="p-4"><b>কাস্টমারের কথা:</b> {o.note}</p>}
  </div>;
}
function Bill({ o, role }: { o: OrderFull; role: string }) {
  return <div className="card p-4"><div className="mb-3 space-y-2.5">{o.items.map((i) => <div key={i.id} className="flex items-center gap-3"><Photo src={i.photo} alt={i.name} className="size-11 shrink-0" /><div className="min-w-0 flex-1"><span className="block font-medium">{i.name}</span><span className="text-muted">{unitText(i.unit)} × {bn(i.qty)}</span></div><span>{tk(i.price * i.qty)}</span></div>)}</div>
    <div className="space-y-1 border-t border-line pt-3"><Line a="পণ্যের দাম" b={tk(o.items_total)} /><Line a="রিকশা ভাড়া" b={tk(o.fare)} /><div className="text-lg font-bold"><Line a={o.paid_at ? 'মোট, দেওয়া হয়ে গেছে' : 'মোট'} b={tk(o.items_total + o.fare)} /></div>{o.commission > 0 && (role === 'seller' || role === 'admin') && <div className="text-muted"><Line a="Sodai কমিশন (ওয়ালেট থেকে)" b={tk(o.commission)} /></div>}</div></div>;
}
function Steps({ o }: { o: OrderFull }) {
  const s: [string, string | null][] = [['অর্ডার হয়েছে', o.created_at], ['দোকান গ্রহণ করেছে', o.accepted_at], ['প্যাকিং শেষ', o.ready_at], ['রাইডার ঠিক হয়েছে', o.assigned_at], ['রাইডার দোকানে পৌঁছেছে', o.arrived_at], ['রওনা হয়েছে', o.picked_at], ['পৌঁছে গেছে', o.delivered_at], ['দোকান অনলাইনে টাকা পেয়েছে', o.paid_at], [o.collected === 'online' ? 'রাইডার ভাড়া পেয়েছে' : 'দোকান টাকা পেয়েছে', o.cash_settled_at], ['টাকা ফেরত দেওয়া হয়েছে', o.refunded_at]];
  const done = s.filter(([, t]) => t).sort((a, b) => +new Date(a[1]!) - +new Date(b[1]!));
  return <ol className="card space-y-2 p-4">{done.map(([t, at]) => <li key={t} className="flex items-center gap-3"><Check className="size-5 text-good" /><span className="flex-1">{t}</span><span className="text-muted">{clock(at!)}</span></li>)}</ol>;
}
