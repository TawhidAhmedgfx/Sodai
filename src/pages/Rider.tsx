import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, ChevronDown, ChevronRight, House, ReceiptText, Store } from 'lucide-react';
import { unitText } from '../lang';
import { rows, rpc, sb } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { ago, bd, bn, clock, day, kmText, statusText, tk } from '../lib/format';
import { plan, rideMinutes, airKm, type Job } from '../lib/route';
import { Bg, getPos, isApp } from '../lib/native';
import type { Order, QueueRow } from '../lib/types';
import { confirm, Empty, Failed, Go, Head, Loading, Photo, Sheet, Switch, toast } from '../ui/kit';
import { HomeBar, HomeBody } from '../ui/brand';
import { Listen } from '../ui/easy';
import { Gate, OpenChip } from './Seller';

type Work = Order & { shops: { lat: number | null; lng: number | null; address: string | null } | null };
export function RiderHome() {
  const { me, rider } = useApp(), { act, busy } = useAct(), on = rider!.is_online, ok = me!.status === 'active';
  const queue = useData(async () => ok && on ? rpc<QueueRow[]>('rider_queue') : [], [ok, on], 8000);
  const jobs = useData(() => rows<Work[]>(sb.from('orders').select('*, shops(lat, lng, address)').eq('rider_id', me!.id).is('closed_at', null).order('id')), [me!.id], 15000);
  // In a browser the page itself reports the place. In the Android app the background service does.
  const sent = useRef(0);
  useEffect(() => {
    if (isApp || !on || !ok || !navigator.geolocation) return;
    let at: { p_lat: number; p_lng: number } | null = null, last = '';
    const send = () => { const now = JSON.stringify(at); if (now === last && Date.now() - sent.current < 20000) return; last = now; sent.current = Date.now(); rpc('set_online', { p_on: true, ...at }).catch(() => {}); };
    const w = navigator.geolocation.watchPosition((p) => { const first = !at; at = { p_lat: p.coords.latitude, p_lng: p.coords.longitude }; if (first) send(); }, () => {}, { enableHighAccuracy: true });
    const t = setInterval(send, 5000);
    return () => { navigator.geolocation.clearWatch(w); clearInterval(t); };
  }, [on, ok]);
  const flip = (v: boolean) => act(async () => {
    if (!v) return rpc('set_online', { p_on: false });
    const p = await getPos().catch((e: Error) => { toast(e.message, 'তবু ডাক পাবেন, কিন্তু দোকান আপনার দূরত্ব দেখবে না', undefined, true); return null; });
    await rpc('set_online', { p_on: true, p_lat: p?.lat ?? null, p_lng: p?.lng ?? null });
    if (isApp && !(await Bg.info()).batteryFree && (await confirm('ফোন লক থাকলেও ডাক পেতে চান?', 'পরের পাতায় "Allow" চাপুন। তাহলে স্ক্রিন বন্ধ থাকলেও ডাক আসবে।', 'চাই'))) await Bg.askBattery();
  }, v ? 'আপনি অনলাইন' : 'আপনি অফলাইন');
  return <><HomeBar photo={me!.photo} name={me!.name} sub={<OpenChip on={on} yes="অনলাইন আছেন" no="অফলাইন আছেন" />}><Switch guide={on ? undefined : 'online'} label="অনলাইন" on={on} disabled={busy || (!ok && !on)} set={flip} /></HomeBar><HomeBody><Gate />
    {!!jobs.data?.length && <Jobs jobs={jobs.data} at={rider?.lat != null ? { lat: rider.lat, lng: rider.lng! } : null} />}
    {!ok ? null : !on ? <Empty icon={<Bike className="size-8" />} title="ডাক পেতে অনলাইন হন">ওপরের সুইচ চাপুন। অনলাইন থাকলেই শুধু আপনার লোকেশন নেওয়া হবে।</Empty>
      : queue.error && !queue.data ? <Failed error={queue.error} retry={queue.reload} /> : !queue.data ? <Loading /> : <Queue rows={queue.data} />}
  </HomeBody></>;
}

/** What to do next, in the best order. The rider can put another order first. */
function Jobs({ jobs, at }: { jobs: Work[]; at: { lat: number; lng: number } | null }) {
  const [first, setFirst] = useState<number | null>(() => Number(localStorage.getItem('sodai-first')) || null);
  const list: Job[] = jobs.map((o) => ({ id: o.id, picked: o.status === 'picked', due: +new Date(o.deliver_by!), shop: o.shops?.lat != null ? { lat: o.shops.lat, lng: o.shops.lng! } : null, home: o.lat != null ? { lat: o.lat, lng: o.lng! } : null }));
  const stops = plan(list, at, first), next = stops[0], o = jobs.find((x) => x.id === next.id)!, home = next.kind === 'home', to = list.find((x) => x.id === o.id)![next.kind], km = at && to ? airKm(at, to) * 1.3 : null;
  const pick = (id: number | null) => { setFirst(id); if (id) localStorage.setItem('sodai-first', String(id)); else localStorage.removeItem('sodai-first'); };
  const rest = jobs.filter((x) => x.id !== o.id).sort((x, y) => stops.findIndex((s) => s.id === x.id) - stops.findIndex((s) => s.id === y.id));
  return <section className="mb-6 space-y-3">
    <div className="overflow-hidden rounded-2xl bg-brand-btn text-white"><Link data-guide="job" to={'/order/' + o.id} className="flex items-center gap-3 p-4"><span className="grid size-13 shrink-0 place-items-center rounded-full bg-white text-brand-btn">{home ? <House /> : <Store />}</span>
      <span className="min-w-0 flex-1"><span className="opacity-90">{jobs.length > 1 ? 'এবার যান' : home ? 'পৌঁছে দিন' : 'দোকান থেকে আনুন'}{km != null && `, প্রায় ${bn(rideMinutes(km))} মিনিট`}</span><b className="block truncate text-xl">{home ? o.customer_name : o.shop_name}</b><span className="block truncate opacity-90">{home ? `${o.address}, ${o.area_name}` : o.shops?.address || statusText[o.status]}</span></span><ChevronRight className="shrink-0" /></Link>
      <p className="flex justify-between gap-3 bg-black/15 px-4 py-2 font-semibold"><span>{home ? (o.paid_at ? 'টাকা দেওয়া হয়ে গেছে' : `নগদ নেবেন ${tk(o.items_total + o.fare)}`) : `আপনার ভাড়া ${tk(o.fare)}`}</span><span>{clock(o.deliver_by!)} এর মধ্যে</span></p></div>
    {rest.map((x) => <div key={x.id} className="card flex items-center gap-3 p-3 pl-4"><Link to={'/order/' + x.id} className="min-w-0 flex-1"><span className="text-muted">এরপর</span><b className="block truncate">{x.status === 'picked' ? `${x.customer_name}, ${x.area_name}` : x.shop_name}</b><span className="block text-muted">{x.status === 'picked' ? 'পৌঁছে দিতে হবে' : 'দোকান থেকে আনতে হবে'}, {clock(x.deliver_by!)} এর মধ্যে</span></Link><button className="btn btn-line btn-sm shrink-0" onClick={() => pick(x.id)}>আগে যাব</button></div>)}
    {first === o.id && rest.length > 0 && <button className="py-1 font-semibold text-brand-ink" onClick={() => pick(null)}>কাছেরটা আগে, নিজে থেকে সাজান</button>}</section>;
}

const itemsText = (q: QueueRow) => q.items.map((i) => `${i.name} ×${bn(i.qty)}`).join(', ');
/** Orders that wait for a rider. Calls stand open, the rest folds behind one bar with the newest on it. */
function Queue({ rows }: { rows: QueueRow[] }) {
  const { act, busy } = useAct(), [open, setOpen] = useState(false), [see, setSee] = useState<number | null>(null);
  const free = rows.filter((q) => !q.taken), calls = free.filter((q) => q.called), rest = rows.filter((q) => !calls.includes(q)), top = free.find((q) => !q.called) ?? free[0];
  const take = (q: QueueRow) => act(async () => { await rpc('answer_offer', { o: q.id, p_yes: true }); setSee(null); }, 'কাজটি আপনার। দোকানে যান');
  const Take = ({ q, className = 'btn-main' }: { q: QueueRow; className?: string }) => q.taken ? <button disabled className="btn w-full bg-line text-muted">অন্য রাইডার নিয়েছে</button> : q.fare_open ? <button disabled className="btn w-full bg-warn-soft text-warn">ভাড়া ঠিক হচ্ছে</button> : <Go data-guide="go" busy={busy} className={className + ' w-full'} onClick={() => take(q)}>আমি যাব</Go>;
  const where = (q: QueueRow) => <><p className="flex gap-3"><Store className="mt-0.5 size-5 shrink-0 text-brand-ink" /><span><b>{q.shop_name}</b><span className="block text-muted">{[q.shop_address, q.shop_area, kmText(q.km)].filter(Boolean).join(', ')}</span></span></p><p className="flex gap-3"><House className="mt-0.5 size-5 shrink-0 text-good" /><span><b>{q.area_name}</b>{q.address && <span className="block text-muted">{q.address}</span>}</span></p></>;
  const now = rows.find((q) => q.id === see);
  if (!rows.length) return <Empty icon={<Bike className="size-8" />} title="এখন কোনো অর্ডার নেই">নতুন কাজ এলে শব্দ হবে।</Empty>;
  return <>
    {!!calls.length && <section className="mb-6 space-y-4"><h2 className="text-lg">আপনাকে ডাকছে</h2>{calls.map((q) => <div key={q.id} className="card ring-now overflow-hidden"><div className="flex items-center justify-between bg-brand-btn px-4 py-2.5 text-white"><b className="text-2xl">ভাড়া {tk(q.fare)}</b>{q.direct && <b className="flex-1 text-right">শুধু আপনাকে ডেকেছে</b>}<Listen className="-my-1 ml-3 !size-11" text={`${q.shop_name} থেকে ${q.area_name} যেতে হবে। ভাড়া ${tk(q.fare)}। গেলে "আমি যাব" চাপুন।`} /></div>
      <div className="space-y-2 p-4">{where(q)}<button className="py-1 text-left font-semibold text-brand-ink" onClick={() => setSee(q.id)}>{bn(q.items.length)} ধরনের পণ্য, সব দেখুন</button>
        <div className="grid grid-cols-[1fr_2fr] gap-3"><Go busy={busy} className="btn-line" onClick={() => act(() => rpc('answer_offer', { o: q.id, p_yes: false }))}>না</Go><Take q={q} /></div></div></div>)}</section>}
    {!!rest.length && <section>
      <button data-guide={open ? undefined : 'queue'} aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 rounded-2xl border-2 border-brand bg-card p-4 text-left">
        <span className="grid size-13 shrink-0 place-items-center rounded-full bg-brand-btn text-2xl font-bold text-white">{bn(free.length)}</span>
        <span className="min-w-0 flex-1"><b className="block text-lg">{free.length ? 'টি অর্ডার রাইডার খুঁজছে' : 'সব অর্ডার নেওয়া হয়ে গেছে'}</b>{top && <span className="block truncate text-muted">{top.shop_name}, {ago(top.since)}, {tk(top.fare)}</span>}{top && <span className="block truncate text-muted">{itemsText(top)}</span>}</span>
        <ChevronDown className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
      {open && <div className="mt-3 space-y-3">{rest.map((q) => <div key={q.id} className={`card p-4 ${q.taken ? 'opacity-60 grayscale' : ''}`}>
        <button className="mb-3 flex w-full items-center gap-3 text-left" onClick={() => setSee(q.id)}><Photo src={q.shop_photo} alt={q.shop_name} className="size-13 shrink-0" /><span className="min-w-0 flex-1"><b className="block truncate text-lg">{q.shop_name}</b><span className="block truncate text-muted">{q.area_name} যাবে, {ago(q.since)}</span><span className="block truncate text-muted">{itemsText(q)}</span></span><b className="text-xl">{tk(q.fare)}</b></button><Take q={q} /></div>)}</div>}</section>}
    {now && <Sheet title={`অর্ডার #${bd(now.id)}`} onClose={() => setSee(null)}><div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl bg-brand-soft px-4 py-3"><span>আপনার ভাড়া<span className="block text-muted">{now.packed ? 'পণ্য রেডি' : 'দোকানে প্যাকিং চলছে'}</span></span><b className="text-3xl">{tk(now.fare)}</b></div>
      <div className="space-y-2">{where(now)}</div>
      <ul className="divide-y divide-line rounded-xl border border-line px-4">{now.items.map((i, k) => <li key={k} className="flex justify-between py-2"><span>{i.name}</span><span className="text-muted">{unitText(i.unit)} × {bn(i.qty)}</span></li>)}</ul>
      {now.deliver_by && !now.taken && <p className="text-muted">{clock(now.deliver_by)} এর মধ্যে পৌঁছাতে হবে। কাস্টমারের কাছ থেকে নেবেন {tk(now.items_total + now.fare)}।</p>}
      <Take q={now} /></div></Sheet>}
  </>;
}

export function RiderHistory() {
  const { me } = useApp();
  const d = useData(() => rows<Order[]>(sb.from('orders').select().eq('rider_id', me!.id).not('closed_at', 'is', null).order('id', { ascending: false }).limit(200)), [me!.id]);
  if (!d.data) return <><Head title="হিসাব" />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  const done = d.data.filter((o) => o.status === 'delivered'), sum = (l: Order[]) => l.reduce((a, o) => a + o.fare, 0), today = done.filter((o) => new Date(o.delivered_at!).toDateString() === new Date().toDateString()), open = done.filter((o) => !o.cash_settled_at), owe = open.filter((o) => o.collected !== 'online'), due = open.filter((o) => o.collected === 'online');
  return <><Head title="হিসাব" />
    <div className="mb-8 rounded-2xl bg-brand-btn p-5 text-white"><span className="opacity-90">আজকের ভাড়া</span><b className="block text-4xl">{tk(sum(today))}</b><p className="mt-1 opacity-90">আজ {bn(today.length)}টি, সব মিলিয়ে {bn(done.length)}টি ডেলিভারিতে {tk(sum(done))}</p></div>
    {!!owe.length && <section className="mb-6"><h2 className="mb-2 text-lg">দোকানকে দিতে হবে {tk(owe.reduce((a, o) => a + o.items_total, 0))}</h2><div className="divide-y divide-line rounded-2xl bg-warn-soft">{owe.map((o) => <Link to={'/order/' + o.id} key={o.id} className="flex justify-between p-4"><span>{o.shop_name}, #{bd(o.id)}</span><b>{tk(o.items_total)}</b></Link>)}</div></section>}
    {!!due.length && <section className="mb-6"><h2 className="mb-2 text-lg">দোকান থেকে পাবেন {tk(sum(due))}</h2><div className="divide-y divide-line rounded-2xl bg-good-soft">{due.map((o) => <Link to={'/order/' + o.id} key={o.id} className="flex justify-between p-4"><span>{o.shop_name}, #{bd(o.id)}</span><b>{tk(o.fare)}</b></Link>)}</div></section>}
    {!d.data.length ? <Empty icon={<ReceiptText className="size-8" />} title="এখনো ডেলিভারি হয়নি" /> : <div className="card divide-y divide-line">{d.data.map((o) => <Link key={o.id} to={'/order/' + o.id} className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><b className="block truncate">{o.shop_name} থেকে {o.area_name}</b><span className="text-muted">{day(o.closed_at!)}{o.status !== 'delivered' && `, ${statusText[o.status]}`}</span></div><b className={o.status === 'delivered' ? 'text-good' : 'text-muted'}>{o.status === 'delivered' ? tk(o.fare) : '-'}</b></Link>)}</div>}</>;
}
