import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Check, Navigation, Users } from 'lucide-react';
import { rpc } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { bd, bn, clock, day, digits, kmText, statusText, tk, tone } from '../lib/format';
import type { NearRider, OrderFull } from '../lib/types';
import { MapView, Road, type Pin } from '../ui/art';
import { askReason, Call, confirm, Empty, Failed, Field, Go, Head, Loading, mmss, Photo, Sheet, toast, useLeft } from '../ui/kit';
import { Line, reorder } from './Customer';

const sellerNo = ['পণ্য শেষ', 'দোকান বন্ধ করছি', 'এত দূরে পাঠানো যাবে না', 'দাম ভুল ছিল'];
const custNo = ['ভুলে অর্ডার করেছি', 'দেরি হচ্ছে', 'আর লাগবে না'];

export default function OrderPage() {
  const id = Number(useParams().id), { me } = useApp();
  const d = useData(() => rpc<OrderFull>('get_order', { o: id }), [id], 8000), o = d.data;
  if (!o) return <><Head title="অর্ডার" back />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  const role = me!.role, live = !o.closed_at;
  return <><Head title={`অর্ডার #${bd(o.id)}`} back><span className={`chip ${tone(o.status)}`}>{statusText[o.status]}</span></Head>
    <div className="space-y-4">
      {(live || o.status === 'delivered') && <Road o={o} />}
      <Now o={o} role={role} />
      {role === 'seller' && <SellerWork o={o} />}{role === 'rider' && <RiderWork o={o} />}{role === 'customer' && <CustomerWork o={o} />}{role === 'admin' && <AdminWork o={o} />}
      <People o={o} role={role} />
      {live && <Track o={o} />}
      <Bill o={o} role={role} />
      <Steps o={o} />
    </div></>;
}

/** The one sentence that says where things stand, with the clock that matters now */
function Now({ o, role }: { o: OrderFull; role: string }) {
  const accept = useLeft(o.status === 'placed' ? o.accept_by : null), left = useLeft(!o.closed_at && o.status !== 'placed' ? o.deliver_by : null);
  if (o.closed_at) return o.status === 'delivered' ? <p className="rounded-xl bg-good-soft px-4 py-3 font-semibold text-good">{day(o.delivered_at!)} এ পৌঁছে গেছে</p>
    : <p className="rounded-xl bg-bad-soft px-4 py-3 text-bad"><b>{statusText[o.status]}</b>{o.close_reason && <span className="block">{o.close_reason}</span>}</p>;
  const s = o.status === 'placed' ? accept : left, late = s < 0;
  const text = o.status === 'placed' ? (late ? 'সময় শেষ, একটু অপেক্ষা করুন' : role === 'seller' ? 'এর মধ্যে গ্রহণ করুন' : 'দোকান সাড়া দেওয়ার সময়') : late ? 'দেরি হয়ে গেছে' : 'এর মধ্যে পৌঁছানোর কথা';
  return <div className={`flex items-center justify-between rounded-2xl px-5 py-3 ${late ? 'bg-bad-soft text-bad' : 'bg-brand-soft'}`}><span className="text-lg font-medium">{text}</span><b className="text-3xl tabular-nums">{late && o.status !== 'placed' ? '+' : ''}{late && o.status === 'placed' ? bd('0:00') : mmss(s)}</b></div>;
}

function CustomerWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), go = useNavigate();
  const other = ['rejected', 'expired', 'cancelled'].includes(o.status);
  return <>
    {o.code && ['assigned', 'picked'].includes(o.status) && <div className="mb-6 rounded-2xl bg-brand-btn p-5 text-center text-white"><p>জিনিস বুঝে পেয়ে রাইডারকে এই কোড বলুন</p><b className="mt-1 block pl-[.35em] text-5xl tracking-[.35em]">{bd(o.code)}</b></div>}
    {['placed', 'accepted'].includes(o.status) && <Go busy={busy} className="btn-bad w-full" onClick={async () => { const w = await askReason('অর্ডার বাতিল করবেন?', custNo, 'বাতিল করুন'); if (w) act(() => rpc('cancel_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); }}>অর্ডার বাতিল করুন</Go>}
    {o.closed_at && <div className="grid gap-3">
      {other && <Link to={'/?q=' + encodeURIComponent(o.items[0].name)} className="btn btn-main">অন্য দোকানে খুঁজুন</Link>}
      <Go busy={busy} className={other ? 'btn-line' : 'btn-main'} onClick={() => act(async () => { await reorder(o.id); go('/cart'); })}>আবার অর্ডার করুন</Go></div>}
  </>;
}

function SellerWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), { settings } = useApp(), [mins, setMins] = useState<number | null>(null), [pick, setPick] = useState(false);
  const no = <Go busy={busy} className="btn-bad" onClick={async () => { const w = await askReason('অর্ডার নেবেন না?', sellerNo, 'বাতিল করুন', 'কাস্টমার কারণটা দেখতে পাবে।'); if (w) act(() => rpc('reject_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); }}>নেব না</Go>;
  const m = mins ?? settings.delivery_minutes, waiting = useLeft(o.status === 'ready' ? o.called_at : null);
  if (o.status === 'placed') return <div className="card p-4"><p className="mb-2 font-semibold">কত মিনিটে পৌঁছে দিতে পারবেন?</p><div className="mb-4 flex flex-wrap gap-2">{[...new Set([30, 45, 60, 90, settings.delivery_minutes])].sort((a, b) => a - b).map((x) => <button key={x} aria-pressed={x === m} className={`btn btn-sm ${x === m ? 'btn-on' : 'btn-line'}`} onClick={() => setMins(x)}>{bn(x)} মিনিট</button>)}</div>
    <div className="grid grid-cols-[1fr_2fr] gap-3">{no}<Go busy={busy} onClick={() => act(() => rpc('accept_order', { o: o.id, p_minutes: m }), 'অর্ডার গ্রহণ করেছেন')}>গ্রহণ করুন</Go></div></div>;
  if (o.status === 'accepted') return <div className="grid grid-cols-[1fr_2fr] gap-3">{no}<Go busy={busy} onClick={() => act(() => rpc('mark_ready', { o: o.id }), 'এখন রাইডার ডাকুন')}><Check />প্যাকিং শেষ, রেডি</Go></div>;
  if (o.status === 'ready') return <div className="card space-y-3 p-4">
    {o.called_at && <p className="font-medium">{o.call_rider ? 'একজন রাইডারকে ডাকা হয়েছে' : 'কাছের সব রাইডারকে ডাকা হয়েছে'}, {mmss(waiting)} মিনিট আগে</p>}
    <Go busy={busy} className="btn-main w-full" onClick={async () => { const n = await act(() => rpc<number>('call_riders', { o: o.id })); if (n !== undefined) toast(n ? `${bn(n)} জন রাইডার ডাক পেয়েছে` : 'এখন কোনো রাইডার ফ্রি নেই', n ? 'যে আগে ধরবে, সে আসবে' : 'কেউ অনলাইনে এলে ডাকটা দেখতে পাবে'); }}><Users />{o.called_at ? 'সবাইকে আবার ডাকুন' : 'কাছের রাইডার ডাকুন'}</Go>
    <div className="grid grid-cols-[1fr_2fr] gap-3">{no}<button className="btn btn-line" onClick={() => setPick(true)}>নিজে একজন বাছুন</button></div>{pick && <Riders o={o} close={() => setPick(false)} />}</div>;
  if (o.status === 'assigned') return <Handover o={o} mine={!!o.seller_tick} text="রাইডারকে পণ্য দিয়েছি" />;
  if (o.status === 'delivered' && !o.cash_settled_at) return <Go busy={busy} className="btn-main w-full" onClick={async () => { if (await confirm(`${tk(o.items_total)} হাতে পেয়েছেন?`, `${o.rider?.name} এর কাছ থেকে টাকা গুনে নিন।`, 'পেয়েছি')) act(() => rpc('confirm_cash', { o: o.id }), 'হিসাব মিলেছে'); }}>রাইডারের কাছ থেকে {tk(o.items_total)} পেয়েছি</Go>;
  return null;
}
function Riders({ o, close }: { o: OrderFull; close: () => void }) {
  const d = useData(() => rpc<NearRider[]>('nearby_riders', { o: o.id }), [o.id], 10000), { act, busy } = useAct();
  const pins = useMemo<Pin[]>(() => [...(o.shop.lat ? [{ id: 's', lat: o.shop.lat, lng: o.shop.lng!, kind: 'shop' as const, label: o.shop.name }] : []), ...(d.data ?? []).filter((r) => (r as NearRider & { lat: number }).lat).map((r) => ({ id: r.id, ...(r as unknown as { lat: number; lng: number }), kind: 'rider' as const, label: r.name }))], [d.data, o.shop]);
  return <Sheet title="কাছের রাইডার" onClose={close}>{!d.data ? <Loading /> : !d.data.length ? <Empty icon={<Users />} title="এখন কেউ ফ্রি নেই">একটু পরে আবার দেখুন, বা সবাইকে ডাক দিয়ে রাখুন।</Empty> : <>
    {pins.length > 0 && <MapView pins={pins} className="mb-3 h-48" />}
    <div className="divide-y divide-line">{d.data.map((r) => <div key={r.id} className="flex items-center gap-3 py-3"><Photo round src={r.photo} alt={r.name} className="size-12" /><div className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="text-muted">{[r.vehicle, kmText(r.km)].filter(Boolean).join(', ')}</span></div><Go busy={busy} className="btn-main btn-sm" onClick={() => act(() => rpc('call_riders', { o: o.id, p_rider: r.id }), r.name + ' কে ডাকা হয়েছে').then(close)}>ডাকুন</Go></div>)}</div></>}</Sheet>;
}
function Handover({ o, mine, text }: { o: OrderFull; mine: boolean; text: string }) {
  const { act, busy } = useAct();
  return <div className="card space-y-3 p-4"><p className="text-muted">পণ্য হাতবদলের সময় দোকানদার আর রাইডার দুজনেই টিক দেবেন।</p>
    {mine ? <p className="flex items-center gap-2 font-semibold text-good"><Check />আপনি টিক দিয়েছেন। অন্যজনের টিকের অপেক্ষা</p> : <Go busy={busy} className="btn-main w-full" onClick={() => act(() => rpc('tick_handover', { o: o.id }), 'টিক দেওয়া হয়েছে')}><Check />{text}</Go>}
    <button disabled={busy} className="py-2 font-semibold text-bad" onClick={async () => { const w = await askReason('রাইডার বদলাবেন?', ['গাড়ি নষ্ট', 'আসতে দেরি হচ্ছে', 'অন্য কাজ পড়েছে'], 'বদলান', 'অর্ডারটি আবার রাইডার খোঁজার ধাপে যাবে।'); if (w) act(() => rpc('release_order', { o: o.id, p_reason: w }), 'রাইডার বাদ দেওয়া হয়েছে'); }}>রাইডার বদলাতে চাই</button></div>;
}

function RiderWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), [code, setCode] = useState('');
  if (o.status === 'assigned') return <Handover o={o} mine={!!o.rider_tick} text="পণ্য বুঝে পেয়েছি" />;
  if (o.status !== 'picked') return o.status === 'delivered' && !o.cash_settled_at ? <p className="rounded-xl bg-warn-soft px-4 py-3 font-medium">দোকানকে {tk(o.items_total)} দিন। দোকানদার টিক দিলে হিসাব শেষ।</p> : null;
  return <div className="card space-y-4 p-4"><div className="text-center"><p className="text-muted">কাস্টমারের কাছ থেকে নগদ নিন</p><b className="text-4xl">{tk(o.items_total + o.fare)}</b><p className="text-muted">দোকানের {tk(o.items_total)}, আপনার ভাড়া {tk(o.fare)}</p></div>
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(async () => { if (!(await rpc<boolean>('complete_delivery', { o: o.id, p_code: code }))) { setCode(''); throw new Error('কোড মেলেনি। কাস্টমারের অ্যাপে কোডটি দেখে নিন'); } }, 'ডেলিভারি শেষ'); }}>
      <Field label="কাস্টমারের ৪ সংখ্যার কোড"><input className="input text-center text-3xl tracking-[.4em]" inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(digits(e.target.value).slice(0, 4))} /></Field><Go busy={busy} className="btn-main w-full" disabled={code.length !== 4}>পৌঁছে দিয়েছি</Go></form>
    <button disabled={busy} className="w-full py-2 font-semibold text-bad" onClick={async () => { const w = await askReason('ডেলিভারি দেওয়া যায়নি?', ['বাড়িতে কেউ নেই', 'ফোন ধরছে না', 'কাস্টমার নিতে চায়নি', 'ঠিকানা ভুল'], 'ফেরত নিন', 'পণ্য দোকানে ফেরত দিতে হবে।'); if (w) act(() => rpc('return_order', { o: o.id, p_reason: w }), 'পণ্য দোকানে ফেরত দিন'); }}>দেওয়া যায়নি, ফেরত নিচ্ছি</button></div>;
}
function AdminWork({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(); if (o.closed_at) return null;
  return <div className="grid gap-3 sm:grid-cols-2"><Go busy={busy} className="btn-bad" onClick={async () => { const w = await askReason('অর্ডার বাতিল করবেন?', ['কাস্টমার ফোনে জানিয়েছে', 'দোকানের সমস্যা', 'রাইডার পাওয়া যায়নি'], 'বাতিল করুন', 'সবাই কারণটা দেখতে পাবে।'); if (w) act(() => rpc('cancel_order', { o: o.id, p_reason: w }), 'অর্ডার বাতিল হয়েছে'); }}>অর্ডার বাতিল করুন</Go>
    {o.status === 'picked' && <Go busy={busy} className="btn-line" onClick={async () => { const w = await askReason('কোড ছাড়া শেষ করবেন?', ['কাস্টমার ফোনে নিশ্চিত করেছে'], 'শেষ করুন', 'কাস্টমার পণ্য পেয়েছে, এটা ফোনে জেনে নিন।'); if (w) act(() => rpc('admin_finish_order', { o: o.id, p_reason: w }), 'অর্ডার শেষ হয়েছে'); }}>পৌঁছে গেছে, শেষ করুন</Go>}</div>;
}

function People({ o, role }: { o: OrderFull; role: string }) {
  const row = (photo: string | null | undefined, name: string, sub: string, phone: string) => <div className="flex items-center gap-3 p-4"><Photo round src={photo} alt={name} className="size-14 shrink-0 text-xl" /><div className="min-w-0 flex-1"><b className="block truncate text-lg">{name}</b><span className="block text-muted">{sub}</span></div><Call phone={phone} label={name + ' কে ফোন করুন'} /></div>;
  return <div className="card divide-y divide-line">
    {o.rider && role !== 'rider' && row(o.rider.photo, o.rider.name, `${o.rider.vehicle}, ${bd(o.rider.phone)}`, o.rider.phone)}
    {role !== 'seller' && row(o.shop.photo, o.shop.name, [o.shop.address, o.shop.area].filter(Boolean).join(', '), o.shop.phone)}
    {role !== 'customer' && row(null, o.customer_name, `${o.address}, ${o.area_name}`, o.customer_phone)}
    {o.note && <p className="p-4"><b>কাস্টমারের কথা:</b> {o.note}</p>}
  </div>;
}
function Track({ o }: { o: OrderFull }) {
  const pins = useMemo<Pin[]>(() => [
    ...(o.shop.lat ? [{ id: 's', lat: o.shop.lat, lng: o.shop.lng!, kind: 'shop' as const, label: o.shop.name }] : []),
    ...(o.lat ? [{ id: 'h', lat: o.lat, lng: o.lng!, kind: 'home' as const, label: 'ডেলিভারির জায়গা' }] : []),
    ...(o.rider?.lat ? [{ id: 'r', lat: o.rider.lat, lng: o.rider.lng!, kind: 'rider' as const, label: o.rider.name }] : []),
  ], [o.shop.lat, o.shop.lng, o.lat, o.lng, o.rider?.lat, o.rider?.lng]); // eslint-disable-line
  const { me } = useApp(), to = me!.role === 'rider' ? (o.status === 'picked' ? pins.find((p) => p.id === 'h') : pins.find((p) => p.id === 's')) : null;
  if (!o.rider || !pins.length) return null;
  return <div><MapView pins={pins} /><p className="mt-1.5 text-muted">{o.rider.seen_at && o.rider.lat ? `রাইডারের জায়গা ${clock(o.rider.seen_at)} এ পাওয়া` : 'রাইডারের লোকেশন এখনো পাওয়া যায়নি'}</p>
    {to && <a className="btn btn-line mt-2 w-full" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}`}><Navigation className="size-5" />রাস্তা দেখুন</a>}</div>;
}
function Bill({ o, role }: { o: OrderFull; role: string }) {
  return <div className="card p-4"><div className="mb-3 space-y-2.5">{o.items.map((i) => <div key={i.id} className="flex items-center gap-3"><Photo src={i.photo} alt={i.name} className="size-11 shrink-0" /><div className="min-w-0 flex-1"><span className="block font-medium">{i.name}</span><span className="text-muted">{i.unit} × {bn(i.qty)}</span></div><span>{tk(i.price * i.qty)}</span></div>)}</div>
    <div className="space-y-1 border-t border-line pt-3"><Line a="পণ্যের দাম" b={tk(o.items_total)} /><Line a="রিকশা ভাড়া" b={tk(o.fare)} /><div className="text-lg font-bold"><Line a="মোট নগদ" b={tk(o.items_total + o.fare)} /></div>{o.commission > 0 && (role === 'seller' || role === 'admin') && <div className="text-muted"><Line a="Sodai কমিশন (ওয়ালেট থেকে)" b={tk(o.commission)} /></div>}</div></div>;
}
function Steps({ o }: { o: OrderFull }) {
  const s: [string, string | null][] = [['অর্ডার হয়েছে', o.created_at], ['দোকান গ্রহণ করেছে', o.accepted_at], ['প্যাকিং শেষ', o.ready_at], ['রাইডার ঠিক হয়েছে', o.assigned_at], ['রওনা হয়েছে', o.picked_at], ['পৌঁছে গেছে', o.delivered_at], ['দোকান টাকা পেয়েছে', o.cash_settled_at]];
  const done = s.filter(([, t]) => t);
  return <ol className="card space-y-2 p-4">{done.map(([t, at]) => <li key={t} className="flex items-center gap-3"><Check className="size-5 text-good" /><span className="flex-1">{t}</span><span className="text-muted">{clock(at!)}</span></li>)}</ol>;
}
