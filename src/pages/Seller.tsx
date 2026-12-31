import { KILO, PIECE, UNITS } from '../lib/stored';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ClockAlert, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { tx, unitText } from '../lang';
import { rows, rpc, sb, say } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { bd, bn, day, digits, tk } from '../lib/format';
import type { Order, Product } from '../lib/types';
import { confirm, Empty, Failed, Field, Go, Head, Loading, mmss, Photo, PickPhoto, Sheet, Switch, Tabs, useLeft } from '../ui/kit';
import { HomeBar, HomeBody } from '../ui/brand';
import { OrderRow } from './Customer';

/** Shown instead of work while an account waits or is stopped */
export function Gate() {
  const { me, settings } = useApp();
  if (me!.status === 'active') return null;
  return <div className={`mb-5 rounded-2xl p-5 ${me!.status === 'pending' ? 'bg-warn-soft' : 'bg-bad-soft'}`}><h2 className="flex items-center gap-2 text-lg"><ClockAlert />{me!.status === 'pending' ? 'অনুমোদনের অপেক্ষায়' : 'অ্যাকাউন্ট সাময়িক বন্ধ'}</h2>
    <p className="mt-1">{me!.status === 'pending' ? (me!.role === 'seller' ? 'অ্যাডমিন আপনার তথ্য দেখছে। এর মধ্যে পণ্য তুলে রাখতে পারেন।' : 'অ্যাডমিন আপনার তথ্য দেখছে। এর মধ্যে "আমি" পাতায় নিজের ছবি দিয়ে রাখুন।') : `কারণ: ${tx(me!.status_reason ?? "") || '-'}`}</p>
    {settings.support_phone && <a className="mt-2 inline-block font-semibold text-brand-ink" href={'tel:' + settings.support_phone}>অ্যাডমিনকে ফোন: {bd(settings.support_phone)}</a>}</div>;
}

export function SellerHome() {
  const { me, shop, settings } = useApp(), { act, busy } = useAct(), [tab, setTab] = useState<'run' | 'done'>('run');
  const d = useData(() => rows<Order[]>(sb.from('orders').select().eq('shop_id', me!.id).order('id', { ascending: false }).limit(80)), [me!.id], 15000);
  const wallet = useData(() => rows<{ balance: number }>(sb.from('wallets').select('balance').eq('shop_id', me!.id).single()), [me!.id]);
  const list = d.data ?? [], fresh = list.filter((o) => o.status === 'placed'), run = list.filter((o) => (!o.closed_at && o.status !== 'placed') || (o.status === 'delivered' && !o.cash_settled_at) || (o.refund_due && !o.refunded_at)), done = list.filter((o) => o.closed_at && !run.includes(o));
  const low = settings.wallet_enabled && wallet.data && wallet.data.balance <= settings.wallet_floor;
  return <><HomeBar photo={shop!.photo ?? me!.photo} name={shop!.name} sub={<><OpenChip on={shop!.is_open} yes="দোকান খোলা" no="দোকান বন্ধ" />{settings.wallet_enabled && wallet.data && <Balance n={wallet.data.balance} />}</>}><Switch guide={shop!.is_open ? undefined : 'open'} label="দোকান খোলা" on={shop!.is_open} disabled={busy || (me!.status !== 'active' && !shop!.is_open)} set={(v) => act(async () => { const { error } = await sb.from('shops').update({ is_open: v }).eq('id', me!.id); if (error) throw new Error(say(error)); }, v ? 'দোকান খোলা হয়েছে' : 'দোকান বন্ধ করা হয়েছে')} /></HomeBar>
    <HomeBody><Gate />
    {low && <Link to="/wallet" className="mb-4 block rounded-xl bg-bad-soft px-4 py-3 font-semibold text-bad">ওয়ালেটে টাকা নেই, তাই নতুন অর্ডার আসছে না। টাকা যোগ করুন।</Link>}
    {fresh.map((o) => <Fresh key={o.id} o={o} />)}
    <Tabs value={tab} set={setTab} items={[['run', 'চলছে', run.length], ['done', 'শেষ']]} />
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : <div className="space-y-3">{(tab === 'run' ? run : done).map((o) => <OrderRow key={o.id} o={o} who={o.customer_name} />)}</div>}
    {d.data && !(tab === 'run' ? run : done).length && <Empty icon={<ClipboardList className="size-8" />} title={tab === 'run' ? 'এখন কোনো অর্ডার নেই' : 'এখনো কিছু শেষ হয়নি'}>{tab === 'run' && (shop!.is_open ? 'নতুন অর্ডার এলে শব্দ হবে।' : 'অর্ডার পেতে ওপরের সুইচে দোকান খুলুন।')}</Empty>}
  </HomeBody></>;
}
export const OpenChip = ({ on, yes, no }: { on: boolean; yes: string; no: string }) => <span className="flex min-h-7 items-center gap-1.5 rounded-full bg-white px-3 text-[.95rem] font-semibold text-[#1e293b]"><span className={`size-2.5 rounded-full ${on ? 'bg-[#0b9b6a]' : 'bg-[#94a0ad]'}`} />{on ? yes : no}</span>;
/** Hidden until tapped, and hides itself again */
function Balance({ n }: { n: number }) {
  const [see, set] = useState(false);
  return <button className="ml-1.5 min-h-7 rounded-full bg-white px-3 text-[.95rem] font-semibold text-brand-btn" onClick={() => { set(true); setTimeout(() => set(false), 4000); }}>{see ? tk(n) : 'ব্যালেন্স দেখুন'}</button>;
}
function Fresh({ o }: { o: Order }) {
  const left = useLeft(o.accept_by);
  return <Link data-guide="new-order" to={'/order/' + o.id} className="ring-now mb-4 flex items-center gap-4 rounded-2xl bg-brand-btn p-4 text-white"><div className="min-w-0 flex-1"><b className="block text-xl">নতুন অর্ডার, {tk(o.items_total)}</b><span className="block truncate">{o.customer_name}, {o.area_name}</span></div><b className="text-3xl tabular-nums">{left > 0 ? mmss(left) : bd('0:00')}</b></Link>;
}

export function SellerProducts() {
  const { me, shop, cats } = useApp(), [edit, setEdit] = useState<Partial<Product> | null>(null), [q, setQ] = useState(''), { act } = useAct();
  const d = useData(() => rows<Product[]>(sb.from('products').select().eq('shop_id', me!.id).order('id', { ascending: false })), [me!.id]);
  const list = d.data?.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return <><Head title="আমার পণ্য"><button data-guide="new-product" className="btn btn-main btn-sm" onClick={() => setEdit({ category_id: shop!.category_id, unit: KILO, in_stock: true, keywords: '' })}><Plus className="size-5" />নতুন পণ্য</button></Head>
    {(d.data?.length ?? 0) > 6 && <input type="search" className="input mb-4" placeholder="নিজের পণ্য খুঁজুন" aria-label="নিজের পণ্য খুঁজুন" value={q} onChange={(e) => setQ(e.target.value)} />}
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !list ? <Loading /> : !d.data!.length ? <Empty icon={<Package className="size-8" />} title="এখনো পণ্য তোলেননি">ছবি আর দাম দিয়ে প্রথম পণ্যটি যোগ করুন।</Empty>
      : <div className="card divide-y divide-line">{list.map((p) => <div key={p.id} className="flex items-center gap-3 p-3"><Photo src={p.photo} alt={p.name} className="size-16 shrink-0" />
        <button className="min-w-0 flex-1 text-left" disabled={p.status === 'banned'} onClick={() => setEdit(p)}><b className="block truncate">{p.name}</b><span className="flex items-center gap-1.5 text-muted"><b className="text-ink">{tk(p.price)}</b> {unitText(p.unit)} {p.status !== 'banned' && <Pencil className="size-4" />}</span>
          {p.status === 'pending' && <span className="chip bg-warn-soft">অ্যাডমিন দেখছে</span>}{p.status === 'banned' && <span className="block text-bad">বন্ধ করা হয়েছে: {tx(p.status_reason ?? '')}</span>}</button>
        {p.status !== 'banned' && <label className="text-center text-[.875rem] text-muted"><Switch label={p.name + ' আছে'} on={p.in_stock} set={(v) => act(async () => { const { error } = await sb.from('products').update({ in_stock: v }).eq('id', p.id); if (error) throw new Error(say(error)); })} /><span className="block">{p.in_stock ? 'আছে' : 'নেই'}</span></label>}</div>)}</div>}
    {edit && <Edit p={edit} cats={cats.filter((c) => c.active)} close={() => setEdit(null)} />}</>;
}
function Edit({ p, cats, close }: { p: Partial<Product>; cats: { id: number; name: string; needs_review: boolean }[]; close: () => void }) {
  const { me } = useApp(), { act, busy } = useAct(), [f, setF] = useState(p), set = (v: Partial<Product>) => setF((o) => ({ ...o, ...v }));
  const save = async () => { const ok = await act(async () => {
    const row = { name: f.name!.trim(), unit: f.unit!.trim() || PIECE, price: f.price, category_id: f.category_id, photo: f.photo ?? null, keywords: f.keywords ?? '', in_stock: f.in_stock };
    const { error } = f.id ? await sb.from('products').update(row).eq('id', f.id) : await sb.from('products').insert({ ...row, shop_id: me!.id });
    if (error) throw new Error(say(error)); return true;
  }, f.id ? 'বদল সেভ হয়েছে' : 'পণ্য যোগ হয়েছে'); if (ok) close(); };
  return <Sheet title={f.id ? 'পণ্য বদলান' : 'নতুন পণ্য'} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <div className="text-center"><PickPhoto uid={me!.id} src={f.photo ?? null} label="পণ্যের ছবি" onDone={(photo) => set({ photo })} /></div>
    <Field label="পণ্যের নাম"><input className="input" value={f.name ?? ''} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="যেমন: মিনিকেট চাল" /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="দাম (টাকা)"><input className="input" inputMode="numeric" value={f.price ?? ''} onChange={(e) => set({ price: Number(digits(e.target.value).slice(0, 7)) || undefined })} /></Field><Field label="কতটুকুর দাম"><input className="input" value={f.unit ?? ''} maxLength={40} list="units" onChange={(e) => set({ unit: e.target.value })} /><datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist></Field></div>
    <Field label="ধরন" hint={cats.find((c) => c.id === f.category_id)?.needs_review ? 'ওষুধ অ্যাডমিন দেখে অনুমোদন দেবে। প্রেসক্রিপশনের ওষুধ তোলা যাবে না।' : undefined}><select className="input" value={f.category_id} onChange={(e) => set({ category_id: Number(e.target.value) })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <Field label="খোঁজার শব্দ" hint="মানুষ আর কী কী লিখে খুঁজতে পারে"><input className="input" value={f.keywords ?? ''} maxLength={300} onChange={(e) => set({ keywords: e.target.value })} placeholder="miniket, চিকন চাল" /></Field>
    <Go busy={busy} className="btn-main w-full" disabled={!f.name?.trim() || !f.price}>{f.id ? 'সেভ করুন' : 'পণ্য যোগ করুন'}</Go>
    {f.id && <button type="button" className="flex w-full items-center justify-center gap-2 py-2 font-semibold text-bad" onClick={async () => { if (await confirm('পণ্যটি মুছবেন?', f.name, 'মুছুন', true)) { await act(async () => { const { error } = await sb.from('products').delete().eq('id', f.id!); if (error) throw new Error(say(error)); }, 'পণ্য মোছা হয়েছে'); close(); } }}><Trash2 className="size-5" />পণ্য মুছুন</button>}
  </form></Sheet>;
}

interface Tx { id: number; amount: number; kind: 'topup' | 'commission' | 'adjust'; order_id: number | null; note: string | null; created_at: string }
interface Top { id: number; amount: number; trx_id: string; status: 'pending' | 'approved' | 'rejected'; created_at: string }
export function SellerWallet() {
  const { me, settings } = useApp(), { act, busy } = useAct(), [amount, setAmount] = useState(''), [trx, setTrx] = useState('');
  const d = useData(async () => { const [w, tx, top] = await Promise.all([rows<{ balance: number }>(sb.from('wallets').select('balance').eq('shop_id', me!.id).single()), rows<Tx[]>(sb.from('wallet_tx').select().eq('shop_id', me!.id).order('id', { ascending: false }).limit(60)), rows<Top[]>(sb.from('topups').select().eq('shop_id', me!.id).neq('status', 'approved').order('id', { ascending: false }).limit(5))]); return { w, tx, top }; }, [me!.id]);
  if (!d.data) return <><Head title="ওয়ালেট" />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  const c = settings.commission;
  return <><Head title="ওয়ালেট" />
    <div className="mb-8 rounded-2xl bg-brand-btn p-5 text-white"><span className="opacity-90">ব্যালেন্স</span><b className="block text-4xl">{tk(d.data.w.balance)}</b><p className="mt-1 opacity-90">প্রতি ডেলিভারিতে কমিশন: {c.map((x, i) => `${x.upto ? tk(x.upto) + ' পর্যন্ত' : tk(c[i - 1]?.upto ?? 0) + ' এর বেশি হলে'} ${tk(x.fee)}`).join(', ')}। ব্যালেন্স {tk(settings.wallet_floor)} হলে অর্ডার বন্ধ হবে।</p></div>
    {me!.status === 'active' && <form className="card mb-5 space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); act(async () => { await rpc('request_topup', { p_amount: Number(amount), p_trx: trx }); setAmount(''); setTrx(''); }, 'অনুরোধ গেছে, অ্যাডমিন মিলিয়ে দেখবে'); }}>
      <h2 className="text-lg">টাকা যোগ করুন</h2>{settings.bkash_number ? <p>আগে বিকাশে এই নম্বরে <b>সেন্ড মানি</b> করুন: <b className="text-lg text-brand-ink">{bd(settings.bkash_number)}</b>। তারপর নিচে লিখুন।</p> : <p className="text-muted">অ্যাডমিন এখনো বিকাশ নম্বর দেয়নি।</p>}
      {settings.bkash_number && <><div className="grid grid-cols-2 gap-3"><Field label="কত টাকা"><input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(digits(e.target.value).slice(0, 5))} /></Field><Field label="TrxID"><input className="input uppercase" value={trx} maxLength={20} autoComplete="off" onChange={(e) => setTrx(e.target.value)} /></Field></div><Go busy={busy} className="btn-main w-full" disabled={!amount || trx.trim().length < 6}>অনুরোধ পাঠান</Go></>}</form>}
    {d.data.top.map((t) => <div key={t.id} className="mb-2 flex justify-between rounded-xl bg-warn-soft px-4 py-3"><span>{tk(t.amount)}, {t.trx_id}</span><b>{t.status === 'pending' ? 'দেখা হচ্ছে' : 'মেলেনি'}</b></div>)}
    <h2 className="mb-2 mt-5 text-lg">লেনদেন</h2>{!d.data.tx.length ? <p className="text-muted">এখনো কোনো লেনদেন নেই।</p> : <div className="card divide-y divide-line">{d.data.tx.map((t) => <div key={t.id} className="flex items-center justify-between gap-3 p-4"><div><span className="block font-medium">{t.kind === 'commission' ? `কমিশন, অর্ডার #${bd(t.order_id!)}` : t.kind === 'topup' ? 'টাকা যোগ' : t.note}</span><span className="text-muted">{day(t.created_at)}</span></div><b className={t.amount > 0 ? 'text-good' : ''}>{t.amount > 0 ? '+' : ''}{tk(t.amount)}</b></div>)}</div>}
    {d.data.tx.length === 60 && <p className="mt-2 text-muted">শেষ {bn(60)}টি দেখানো হচ্ছে।</p>}</>;
}
