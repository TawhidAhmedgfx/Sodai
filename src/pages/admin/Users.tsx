import { tx } from '../../lang';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, UsersRound } from 'lucide-react';
import { account, rows, rpc, sb } from '../../lib/api';
import { useAct, useApp, useData } from '../../lib/app';
import { accText, accTone, bd, bn, day, en, roleText, statusText, tk, tone } from '../../lib/format';
import type { Order, Product, Profile, Rider, Role, Shop, Status } from '../../lib/types';
import { askReason, Call, confirm, Empty, Failed, Field, Go, Head, Loading, Photo, Sheet, Tabs } from '../../ui/kit';
import { actText, type LogRow } from './Lists';

type Row = Profile & { private_info: { nid: string | null; bkash: string | null } | null; shops: (Shop & { wallets: { balance: number } | null }) | null; riders: (Rider & { rider_areas: { area_id: number }[] }) | null };
const why = { warn: ['দেরিতে ডেলিভারি', 'ভুল দাম', 'খারাপ পণ্য', 'খারাপ ব্যবহার'], restricted: ['বারবার দেরি', 'কাস্টমারের অভিযোগ', 'তথ্য যাচাই চলছে'], banned: ['নকল বা নিষিদ্ধ পণ্য', 'প্রতারণা', 'টাকা নিয়ে সমস্যা'] };

export function Users({ role }: { role: Role }) {
  const [tab, setTab] = useState<'all' | Status>('all'), [q, setQ] = useState(''), [id, setId] = useState<string | null>(null);
  const d = useData(() => {
    let x = sb.from('profiles').select(pickRow).eq('role', role);
    if (tab !== 'all') x = x.eq('status', tab);
    const t = en(q).replace(/[%,()\\*"]/g, ' ').trim(); if (t) x = x.or(`name.ilike.%${t}%,phone.ilike.%${t}%,local_name.ilike.%${t}%`);
    return rows<Row[]>(x.order('created_at', { ascending: false }).limit(200));
  }, [role, tab, q]);
  const open = d.data?.find((u) => u.id === id);
  return <><Head title={roleText[role]} /><input type="search" className="input mb-4" value={q} onChange={(e) => setQ(e.target.value)} placeholder="নাম বা নম্বর দিয়ে খুঁজুন" aria-label="খুঁজুন" />
    <Tabs value={tab} set={setTab} items={[['all', 'সব'], ...(role === 'customer' ? [] : [['pending', 'অনুমোদন বাকি'] as ['pending', string]]), ['active', 'চালু'], ['restricted', 'সাময়িক বন্ধ'], ['banned', 'ব্যান']]} />
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<UsersRound className="size-8" />} title="কেউ নেই" />
      : <div className="card divide-y divide-line">{d.data.map((u) => <button key={u.id} onClick={() => setId(u.id)} className="flex w-full items-center gap-3 p-4 text-left"><Photo round src={u.shops?.photo ?? u.photo} alt={u.shops?.name ?? u.name} className="size-12 shrink-0" /><div className="min-w-0 flex-1"><b className="block truncate">{u.shops?.name ?? u.name}</b><span className="block truncate text-muted">{u.shops ? u.name + ', ' : ''}{bd(u.phone)}</span></div><div className="flex flex-col items-end gap-1"><span className={`chip ${accTone[u.status]}`}>{accText[u.status]}</span>{u.warnings > 0 && <span className="text-sm font-semibold text-bad">সতর্কতা {bn(u.warnings)}</span>}</div><ChevronRight className="shrink-0 text-muted" /></button>)}</div>}
    {open && <Detail u={open} close={() => setId(null)} />}</>;
}

const pickRow = '*, private_info(nid, bkash), shops!shops_id_fkey(*, wallets(balance)), riders!riders_id_fkey(*, rider_areas(area_id))';
/** The same profile, opened from the directory */
export function UserDetail({ id, close }: { id: string; close: () => void }) {
  const d = useData(() => rows<Row>(sb.from('profiles').select(pickRow).eq('id', id).single()), [id]);
  return d.data ? <Detail u={d.data} close={close} /> : <Sheet wide title="..." onClose={close}>{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</Sheet>;
}

function Detail({ u, close }: { u: Row; close: () => void }) {
  const { areas, cats, settings } = useApp(), { act, busy } = useAct(), [pin, setPin] = useState(''), [form, setForm] = useState<'' | 'wallet' | 'name'>(''), [a, setA] = useState(''), [b, setB] = useState('');
  const area = (i: number | null | undefined) => areas.find((x) => x.id === i)?.name;
  const more = useData(async () => { const col = u.role === 'customer' ? 'customer_id' : u.role === 'seller' ? 'shop_id' : 'rider_id';
    const [log, all, done, prod, last] = await Promise.all([rows<LogRow[]>(sb.from('moderation_log').select().eq('user_id', u.id).order('id', { ascending: false }).limit(20)), sb.from('orders').select('id', { count: 'exact', head: true }).eq(col, u.id), sb.from('orders').select('id', { count: 'exact', head: true }).eq(col, u.id).eq('status', 'delivered'), u.role === 'seller' ? rows<Product[]>(sb.from('products').select().eq('shop_id', u.id).order('id', { ascending: false }).limit(60)) : [], rows<Order[]>(sb.from('orders').select().eq(col, u.id).order('id', { ascending: false }).limit(30))]);
    return { log, all: all.count ?? 0, done: done.count ?? 0, prod, last }; }, [u.id]);
  const set = async (s: 'restricted' | 'banned', title: string, yes: string, body: string) => { const w = await askReason(title, why[s], yes, body); if (w) act(() => rpc('admin_set_status', { p_user: u.id, p_status: s, p_reason: w }), accText[s] + ' করা হয়েছে'); };
  const on = (msg: string) => act(() => rpc('admin_set_status', { p_user: u.id, p_status: 'active' }), msg);
  const info: [string, string | null | undefined | false][] = [['দোকানের ধরন', cats.find((c) => c.id === u.shops?.category_id)?.name], ['এলাকা', area(u.shops?.area_id ?? u.area_id)], ['ঠিকানা', [u.holding && 'হোল্ডিং ' + u.holding, u.shops?.address ?? u.address].filter(Boolean).join(', ')], ['দ্বিতীয় নম্বর', u.phone2 && bd(u.phone2)], ['বাবার নাম', u.father_name], ['এলাকায় চেনে', u.local_name], ['NID', u.private_info?.nid && bd(u.private_info.nid)], ['বিকাশ', u.private_info?.bkash && bd(u.private_info.bkash)], ['গাড়ি', u.riders?.vehicle], ['কাজের বাজার', u.riders?.rider_areas.map((x) => area(x.area_id)).join(', ')], ['ওয়ালেট', settings.wallet_enabled && u.shops && tk(u.shops.wallets?.balance ?? 0)], ['অর্ডার', more.data && `${bn(more.data.all)}টি, পৌঁছেছে ${bn(more.data.done)}টি`], ['যোগ দিয়েছে', day(u.created_at)]];
  return <Sheet wide title={u.shops?.name ?? u.name} onClose={close}>
    <div className="mb-4 flex items-center gap-4"><Photo round src={u.photo} alt={u.name} className="size-20 text-2xl" /><div className="min-w-0 flex-1"><b className="block text-lg">{u.name}</b><span className="text-muted">{bd(u.phone)}</span><div className="mt-1 flex gap-1.5"><span className={`chip ${accTone[u.status]}`}>{accText[u.status]}</span>{u.warnings > 0 && <span className="chip bg-bad-soft text-bad">সতর্কতা {bn(u.warnings)}</span>}</div></div><Call phone={u.phone} label="ফোন করুন" /></div>
    {u.status_reason && <p className="mb-4 rounded-xl bg-bad-soft px-4 py-3 text-bad">কারণ: {tx(u.status_reason)}</p>}
    <div className="mb-5 grid grid-cols-2 gap-2">
      {u.status === 'pending' && <Go busy={busy} className="btn-main col-span-2" onClick={() => on('অনুমোদন দেওয়া হয়েছে')}>অনুমোদন দিন</Go>}
      {(u.status === 'restricted' || u.status === 'banned') && <Go busy={busy} className="btn-main col-span-2" onClick={async () => { if (await confirm('আবার চালু করবেন?', 'আগের সতর্কতা মুছে যাবে, সব নম্বর আনব্লক হবে।', 'চালু করুন')) on('আবার চালু হয়েছে'); }}>আনলক করুন</Go>}
      {(u.status === 'active' || u.status === 'restricted') && <Go busy={busy} className="btn-line" onClick={async () => { const w = await askReason('সতর্কতা দেবেন?', why.warn, 'সতর্ক করুন', 'কারণটা তার ফোনে যাবে।'); if (w) act(() => rpc('admin_warn', { p_user: u.id, p_reason: w }), 'সতর্কতা গেছে'); }}>সতর্ক করুন</Go>}
      {u.status === 'active' && <Go busy={busy} className="btn-line" onClick={() => set('restricted', 'সাময়িক বন্ধ করবেন?', 'বন্ধ করুন', 'আনলক না করা পর্যন্ত নতুন কাজ করতে পারবে না।')}>সাময়িক বন্ধ</Go>}
      {u.status !== 'banned' && <Go busy={busy} className="btn-bad" onClick={() => set('banned', 'ব্যান করবেন?', 'ব্যান করুন', 'তার নম্বর, NID, বিকাশ আর ফোন দিয়ে নতুন অ্যাকাউন্ট খোলা যাবে না।')}>{u.status === 'pending' ? 'বাতিল ও ব্যান' : 'ব্যান করুন'}</Go>}
      <Go busy={busy} className="btn-line" onClick={async () => { if (await confirm('নতুন PIN দেবেন?', 'আগে ফোন করে নিশ্চিত হন যে মানুষটা সে-ই। পুরোনো PIN আর চলবে না।', 'নতুন PIN')) { const r = await act(() => account<{ pin: string }>({ action: 'reset_pin', user_id: u.id })); if (r) setPin(r.pin); } }}>নতুন PIN</Go>
      <button className="btn btn-line" onClick={() => { setForm(form === 'name' ? '' : 'name'); setA(u.name); }}>নাম বদলান</button>{settings.wallet_enabled && u.shops && <button className="btn btn-line" onClick={() => { setForm(form === 'wallet' ? '' : 'wallet'); setA(''); setB(''); }}>ওয়ালেট বদলান</button>}
    </div>
    {pin && <p className="mb-5 rounded-xl bg-good-soft p-4 text-center">নতুন PIN: <b className="block text-3xl tracking-widest">{bd(pin)}</b>ফোনে জানিয়ে দিন। এটা আর দেখানো হবে না।</p>}
    {form === 'name' && <form className="mb-5 flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await act(() => rpc('admin_edit_user', { p_user: u.id, p_name: a, p_phone2: u.phone2 }), 'নাম বদল হয়েছে'); setForm(''); }}><div className="flex-1"><Field label="নাম"><input className="input" value={a} onChange={(e) => setA(e.target.value)} /></Field></div><Go busy={busy} disabled={a.trim().length < 2}>সেভ</Go></form>}
    {form === 'wallet' && <form className="mb-5 space-y-3 rounded-xl border border-line p-4" onSubmit={async (e) => { e.preventDefault(); await act(() => rpc('admin_adjust_wallet', { p_shop: u.id, p_amount: Number(en(a)), p_note: b }), 'ওয়ালেট বদল হয়েছে'); setForm(''); }}><Field label="কত টাকা" hint="কমাতে চাইলে সামনে - দিন, যেমন -20"><input className="input" value={a} onChange={(e) => setA(e.target.value.replace(/[^0-9০-৯-]/g, ''))} /></Field><Field label="কারণ"><input className="input" value={b} onChange={(e) => setB(e.target.value)} /></Field><Go busy={busy} className="btn-main w-full" disabled={!Number(en(a)) || b.trim().length < 2}>সেভ করুন</Go></form>}
    <dl className="mb-5 divide-y divide-line">{info.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
    {!!more.data?.prod.length && <><h3 className="mb-2">পণ্য</h3><div className="no-bar mb-5 flex gap-3 overflow-x-auto">{more.data.prod.map((p) => <div key={p.id} className="w-24 shrink-0"><Photo src={p.photo} alt={p.name} className="aspect-square w-full" /><span className="block truncate">{p.name}</span><b>{tk(p.price)}</b></div>)}</div></>}
    {!!more.data?.last.length && <><h3 className="mb-2">অর্ডারের ইতিহাস</h3><ul className="mb-5 divide-y divide-line rounded-xl border border-line">{more.data.last.map((o) => <li key={o.id}><Link to={'/order/' + o.id} onClick={close} className="flex items-center gap-3 px-4 py-2.5"><span className="min-w-0 flex-1"><b>#{bd(o.id)}</b> <span className="text-muted">{day(o.created_at)}</span><span className="block truncate">{u.role === 'seller' ? o.customer_name : o.shop_name}</span></span><span className={`chip ${tone(o.status)}`}>{statusText[o.status]}</span><b>{tk(o.items_total + o.fare)}</b></Link></li>)}</ul>{more.data.all > 30 && <p className="mb-5 text-muted">শেষ {bn(30)}টি দেখানো হচ্ছে, মোট {bn(more.data.all)}টি।</p>}</>}
    {!!more.data?.log.length && <><h3 className="mb-2">আগের রেকর্ড</h3><ul className="divide-y divide-line">{more.data.log.map((l) => <li key={l.id} className="py-2"><b>{actText(l.action)}</b>{l.reason && <span> {tx(l.reason)}</span>}<span className="block text-muted">{day(l.created_at)}</span></li>)}</ul></>}
  </Sheet>;
}
