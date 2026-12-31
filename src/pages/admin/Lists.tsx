import { tx } from '../../lang';
import { useState } from 'react';
import { Boxes, ClipboardList, History, Wallet } from 'lucide-react';
import { rows, rpc, sb } from '../../lib/api';
import { useAct, useData } from '../../lib/app';
import { bd, day, digits, en, tk } from '../../lib/format';
import type { Order, Product } from '../../lib/types';
import { askReason, confirm, Empty, Failed, Go, Head, Loading, Photo, Tabs } from '../../ui/kit';
import { OrderRow } from '../Customer';

export function AdminOrders() {
  const [tab, setTab] = useState<'run' | 'late' | 'done' | 'bad'>('run'), [q, setQ] = useState('');
  const d = useData(() => {
    let x = sb.from('orders').select(); const n = digits(q), t = en(q).replace(/[%,()\\*"]/g, ' ').trim();
    if (t) x = n && n === t ? (n.length < 9 ? x.eq('id', Number(n)) : x.eq('customer_phone', n)) : x.or(`shop_name.ilike.%${t}%,customer_name.ilike.%${t}%`);
    else x = tab === 'run' ? x.is('closed_at', null) : tab === 'late' ? x.is('closed_at', null).lt('deliver_by', new Date().toISOString()) : tab === 'done' ? x.eq('status', 'delivered') : x.in('status', ['rejected', 'expired', 'cancelled', 'returned']);
    return rows<Order[]>(x.order('id', { ascending: false }).limit(100));
  }, [tab, q], 15000);
  return <><Head title="অর্ডার" /><input type="search" className="input mb-4" placeholder="অর্ডার নম্বর, ফোন, দোকান বা কাস্টমার" aria-label="অর্ডার খুঁজুন" value={q} onChange={(e) => setQ(e.target.value)} />
    {!q && <Tabs value={tab} set={setTab} items={[['run', 'চলছে'], ['late', 'দেরি হচ্ছে'], ['done', 'পৌঁছেছে'], ['bad', 'হয়নি']]} />}
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : d.data.length ? <div className="space-y-3">{d.data.map((o) => <OrderRow key={o.id} o={o} who={`${o.shop_name}, ${o.customer_name}`} />)}</div> : <Empty icon={<ClipboardList className="size-8" />} title="এখানে কোনো অর্ডার নেই" />}</>;
}

type P = Product & { shops: { name: string } | null };
export function Products() {
  const [tab, setTab] = useState<'pending' | 'active' | 'banned'>('pending'), [q, setQ] = useState(''), { act, busy } = useAct();
  const d = useData(() => { let x = sb.from('products').select('*, shops(name)').eq('status', tab); const t = q.replace(/[%\\]/g, ' ').trim().toLowerCase(); if (t) x = x.ilike('search_text', `%${t}%`); return rows<P[]>(x.order('id', { ascending: false }).limit(100)); }, [tab, q]);
  const set = (p: P, s: string, r?: string) => act(() => rpc('admin_set_product', { p_id: p.id, p_status: s, p_reason: r ?? null }), s === 'active' ? 'পণ্য চালু হয়েছে' : 'পণ্য বন্ধ হয়েছে');
  return <><Head title="পণ্য" /><input type="search" className="input mb-4" placeholder="পণ্য খুঁজুন" aria-label="পণ্য খুঁজুন" value={q} onChange={(e) => setQ(e.target.value)} /><Tabs value={tab} set={setTab} items={[['pending', 'দেখা বাকি'], ['active', 'চালু'], ['banned', 'বন্ধ করা']]} />
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<Boxes className="size-8" />} title="এখানে কোনো পণ্য নেই" /> : <div className="card divide-y divide-line">{d.data.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-3 p-4"><Photo src={p.photo} alt={p.name} className="size-16 shrink-0" /><div className="min-w-0 flex-1"><b className="block">{p.name}</b><span className="text-muted">{tk(p.price)}, {p.unit}, {p.shops?.name}</span>{p.status_reason && <span className="block text-bad">{tx(p.status_reason)}</span>}</div>
      <div className="flex gap-2">{p.status !== 'active' && <Go busy={busy} className="btn-main btn-sm" onClick={() => set(p, 'active')}>{p.status === 'pending' ? 'অনুমোদন' : 'আবার চালু'}</Go>}{p.status !== 'banned' && <Go busy={busy} className="btn-bad btn-sm" onClick={async () => { const w = await askReason('পণ্যটি বন্ধ করবেন?', ['নিষিদ্ধ পণ্য', 'প্রেসক্রিপশনের ওষুধ', 'ভুল ছবি বা নাম', 'নকল পণ্য'], 'বন্ধ করুন', p.name); if (w) set(p, 'banned', w); }}>বন্ধ করুন</Go>}</div></div>)}</div>}</>;
}

interface T { id: number; shop_id: string; amount: number; trx_id: string; status: string; created_at: string; shops: { name: string } | null }
export function Topups() {
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending'), { act, busy } = useAct();
  const d = useData(() => rows<T[]>(sb.from('topups').select('*, shops(name)').eq('status', tab).order('id', { ascending: false }).limit(100)), [tab]);
  const go = async (t: T, ok: boolean) => { if (await confirm(ok ? `${tk(t.amount)} যোগ করবেন?` : 'অনুরোধ বাতিল করবেন?', ok ? `বিকাশে TrxID ${t.trx_id} আর টাকার পরিমাণ মিলিয়ে নিন।` : `${t.shops?.name}, TrxID ${t.trx_id}`, ok ? 'মিলেছে, যোগ করুন' : 'বাতিল করুন', !ok)) act(() => rpc('admin_decide_topup', { p_id: t.id, p_ok: ok }), ok ? 'টাকা যোগ হয়েছে' : 'অনুরোধ বাতিল হয়েছে'); };
  return <><Head title="ওয়ালেটের টাকা" /><Tabs value={tab} set={setTab} items={[['pending', 'দেখা বাকি'], ['approved', 'যোগ হয়েছে'], ['rejected', 'বাতিল']]} />
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<Wallet className="size-8" />} title="এখানে কিছু নেই" /> : <div className="card divide-y divide-line">{d.data.map((t) => <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><b className="block text-lg">{tk(t.amount)}, {t.shops?.name}</b><span className="text-muted">TrxID <b className="select-all text-ink">{t.trx_id}</b>, {day(t.created_at)}</span></div>{t.status === 'pending' && <div className="flex gap-2"><Go busy={busy} className="btn-bad btn-sm" onClick={() => go(t, false)}>মেলেনি</Go><Go busy={busy} className="btn-main btn-sm" onClick={() => go(t, true)}>যোগ করুন</Go></div>}</div>)}</div>}</>;
}

export interface LogRow { id: number; action: string; reason: string | null; created_at: string; profiles?: { name: string } | null }
const acts: Record<string, string> = { approve: 'অনুমোদন', unlock: 'আনলক', restricted: 'সাময়িক বন্ধ', banned: 'ব্যান', warn: 'সতর্কতা', product_ok: 'পণ্য চালু', product_ban: 'পণ্য বন্ধ', topup_ok: 'টাকা যোগ', topup_no: 'টাকা বাতিল', wallet: 'ওয়ালেট বদল', reset_pin: 'নতুন PIN', edit: 'তথ্য বদল', cancel_order: 'অর্ডার বাতিল', finish_order: 'অর্ডার শেষ', place: 'গ্রাম বা বাজার বদল', place_merge: 'দুই জায়গা এক', release: 'নতুন ভার্সন', pay_ok: 'পেমেন্ট মিলেছে', pay_no: 'পেমেন্ট মেলেনি' };
export const actText = (a: string) => { const [k, n] = a.split(' '); return (acts[k] ?? k) + (n ? ' ' + bd(n) : ''); };
export function Log() {
  const d = useData(() => rows<LogRow[]>(sb.from('moderation_log').select('*, profiles!moderation_log_user_id_fkey(name)').order('id', { ascending: false }).limit(200)), []);
  return <><Head title="রেকর্ড" />{d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<History className="size-8" />} title="এখনো কিছু করা হয়নি" /> : <ul className="card divide-y divide-line">{d.data.map((l) => <li key={l.id} className="p-4"><b>{actText(l.action)}</b>{l.profiles && `, ${l.profiles.name}`}{l.reason && <span className="block">{tx(l.reason)}</span>}<span className="text-muted">{day(l.created_at)}</span></li>)}</ul>}</>;
}
