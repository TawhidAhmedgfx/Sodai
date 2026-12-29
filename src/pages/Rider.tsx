import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Bike, ChevronRight, House, ReceiptText, Store } from 'lucide-react';
import { rows, rpc, sb } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { bd, bn, clock, day, kmText, statusText, tk } from '../lib/format';
import { Bg, getPos, isApp } from '../lib/native';
import type { Offer, Order } from '../lib/types';
import { confirm, Empty, Failed, Go, Head, Loading, Switch, toast } from '../ui/kit';
import { HomeBar, HomeBody } from '../ui/brand';
import { Gate, OpenChip } from './Seller';

export function RiderHome() {
  const { me, rider } = useApp(), { act, busy } = useAct(), on = rider!.is_online, ok = me!.status === 'active';
  const offers = useData(async () => ok && on ? rpc<Offer[]>('rider_offers') : [], [ok, on], 10000);
  const jobs = useData(() => rows<Order[]>(sb.from('orders').select().eq('rider_id', me!.id).is('closed_at', null).order('id')), [me!.id], 15000);
  // In a browser the page itself reports the place. In the Android app the background service does.
  const sent = useRef(0);
  useEffect(() => {
    if (isApp || !on || !ok || !navigator.geolocation) return;
    const w = navigator.geolocation.watchPosition((p) => { if (Date.now() - sent.current < 15000) return; sent.current = Date.now(); rpc('set_online', { p_on: true, p_lat: p.coords.latitude, p_lng: p.coords.longitude }).catch(() => {}); }, () => {}, { enableHighAccuracy: true });
    const t = setInterval(() => rpc('set_online', { p_on: true }).catch(() => {}), 60000);
    return () => { navigator.geolocation.clearWatch(w); clearInterval(t); };
  }, [on, ok]);
  const flip = (v: boolean) => act(async () => {
    if (!v) return rpc('set_online', { p_on: false });
    const p = await getPos().catch((e: Error) => { toast(e.message, 'তবু ডাক পাবেন, কিন্তু দোকান আপনার দূরত্ব দেখবে না', undefined, true); return null; });
    await rpc('set_online', { p_on: true, p_lat: p?.lat ?? null, p_lng: p?.lng ?? null });
    if (isApp && !(await Bg.info()).batteryFree && (await confirm('ফোন লক থাকলেও ডাক পেতে চান?', 'পরের পাতায় "Allow" চাপুন। তাহলে স্ক্রিন বন্ধ থাকলেও ডাক আসবে।', 'চাই'))) await Bg.askBattery();
  }, v ? 'আপনি অনলাইন' : 'আপনি অফলাইন');
  return <><HomeBar photo={me!.photo} name={me!.name} sub={<OpenChip on={on} yes="অনলাইন আছেন" no="অফলাইন আছেন" />}><Switch label="অনলাইন" on={on} disabled={busy || (!ok && !on)} set={flip} /></HomeBar><HomeBody><Gate />
    {!!jobs.data?.length && <section className="mb-6 space-y-3"><h2 className="text-lg">হাতের কাজ</h2>{jobs.data.map((o) => <Link key={o.id} to={'/order/' + o.id} className="flex items-center gap-3 rounded-2xl bg-brand-btn p-4 text-white"><div className="min-w-0 flex-1"><b className="block text-lg">{o.status === 'picked' ? `${o.customer_name}, ${o.area_name}` : o.shop_name}</b><span className="opacity-90">{o.status === 'picked' ? `নেবেন ${tk(o.items_total + o.fare)}` : statusText[o.status]}{o.deliver_by && `, ${clock(o.deliver_by)} এর মধ্যে`}</span></div><ChevronRight /></Link>)}</section>}
    {!ok ? null : !on ? <Empty icon={<Bike className="size-8" />} title="ডাক পেতে অনলাইন হন">ওপরের সুইচ চাপুন। অনলাইন থাকলেই শুধু আপনার লোকেশন নেওয়া হবে।</Empty>
      : offers.error && !offers.data ? <Failed error={offers.error} retry={offers.reload} /> : !offers.data ? <Loading /> : !offers.data.length ? <Empty icon={<Bike className="size-8" />} title="ডাকের অপেক্ষায়">নতুন ডাক এলে শব্দ হবে।</Empty>
      : <section className="space-y-4"><h2 className="text-lg">নতুন ডাক</h2>{offers.data.map((o) => <div key={o.id} className="card ring-now overflow-hidden"><div className="flex items-center justify-between bg-brand-btn px-4 py-2.5 text-white"><b className="text-2xl">ভাড়া {tk(o.fare)}</b>{o.direct && <b>শুধু আপনাকে ডেকেছে</b>}</div>
        <div className="space-y-2 p-4"><p className="flex gap-3"><Store className="mt-0.5 size-5 shrink-0 text-brand-ink" /><span><b>{o.shop_name}</b><span className="block text-muted">{[o.shop_address, o.shop_area, kmText(o.km)].filter(Boolean).join(', ')}</span></span></p><p className="flex gap-3"><House className="mt-0.5 size-5 shrink-0 text-good" /><span><b>{o.area_name}</b><span className="block text-muted">{o.address}</span></span></p>
          <p className="text-muted">{bn(o.items)} ধরনের পণ্য। কাস্টমারের কাছ থেকে নেবেন {tk(o.items_total + o.fare)}</p>
          <div className="grid grid-cols-[1fr_2fr] gap-3 pt-1"><Go busy={busy} className="btn-line" onClick={() => act(() => rpc('answer_offer', { o: o.id, p_yes: false }))}>না</Go><Go busy={busy} onClick={() => act(() => rpc('answer_offer', { o: o.id, p_yes: true }), 'কাজটি আপনার। দোকানে যান')}>আমি যাব</Go></div></div></div>)}</section>}
  </HomeBody></>;
}

export function RiderHistory() {
  const { me } = useApp();
  const d = useData(() => rows<Order[]>(sb.from('orders').select().eq('rider_id', me!.id).not('closed_at', 'is', null).order('id', { ascending: false }).limit(200)), [me!.id]);
  if (!d.data) return <><Head title="হিসাব" />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  const done = d.data.filter((o) => o.status === 'delivered'), sum = (l: Order[]) => l.reduce((a, o) => a + o.fare, 0), today = done.filter((o) => new Date(o.delivered_at!).toDateString() === new Date().toDateString()), owe = done.filter((o) => !o.cash_settled_at);
  return <><Head title="হিসাব" />
    <div className="mb-8 rounded-2xl bg-brand-btn p-5 text-white"><span className="opacity-90">আজকের ভাড়া</span><b className="block text-4xl">{tk(sum(today))}</b><p className="mt-1 opacity-90">আজ {bn(today.length)}টি, সব মিলিয়ে {bn(done.length)}টি ডেলিভারিতে {tk(sum(done))}</p></div>
    {!!owe.length && <section className="mb-6"><h2 className="mb-2 text-lg">দোকানকে দিতে হবে {tk(owe.reduce((a, o) => a + o.items_total, 0))}</h2><div className="divide-y divide-line rounded-2xl bg-warn-soft">{owe.map((o) => <Link to={'/order/' + o.id} key={o.id} className="flex justify-between p-4"><span>{o.shop_name}, #{bd(o.id)}</span><b>{tk(o.items_total)}</b></Link>)}</div></section>}
    {!d.data.length ? <Empty icon={<ReceiptText className="size-8" />} title="এখনো ডেলিভারি হয়নি" /> : <div className="card divide-y divide-line">{d.data.map((o) => <Link key={o.id} to={'/order/' + o.id} className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><b className="block truncate">{o.shop_name} থেকে {o.area_name}</b><span className="text-muted">{day(o.closed_at!)}{o.status !== 'delivered' && `, ${statusText[o.status]}`}</span></div><b className={o.status === 'delivered' ? 'text-good' : 'text-muted'}>{o.status === 'delivered' ? tk(o.fare) : '-'}</b></Link>)}</div>}</>;
}
