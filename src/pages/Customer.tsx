import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, LayoutGrid, MapPin, PackageOpen, ReceiptText, RotateCcw, Search, ShoppingBasket, Smartphone, X } from 'lucide-react';
import { unitText } from '../lang';
import { rows, rpc, sb, say } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { clearCart, fillCart, otherShop, setQty, useCart } from '../lib/cart';
import { bd, bn, day, isEvening, statusText, tk, tone } from '../lib/format';
import type { Pos } from '../lib/native';
import type { Order, OrderFull, PayKind, Product, Shop } from '../lib/types';
import { CatIcon } from '../ui/art';
import { HomeBar, HomeBody } from '../ui/brand';
import { useRelease } from '../ui/update';
import { isWeb } from '../lib/what';
import { payName } from '../ui/pay';
import { LangChip, Listen, MicButton } from '../ui/easy';
import { PinField, PlaceField, PlaceSheet } from '../ui/place';
import { confirm, Empty, Failed, Field, Go, Head, Loading, Photo, Qty, Sheet, toast } from '../ui/kit';

function useAdd() {
  const cart = useCart();
  return async (p: Product, n: number) => {
    if (n > 0 && otherShop(p) && !(await confirm('নতুন ঝুড়ি শুরু করবেন?', `ঝুড়িতে ${cart.shop_name} এর পণ্য আছে। এক অর্ডারে এক দোকানের পণ্য নেওয়া যায়।`, 'নতুন ঝুড়ি'))) return;
    setQty(p, n);
  };
}

function ProductCard({ p, showShop = true }: { p: Product; showShop?: boolean }) {
  const cart = useCart(), add = useAdd(), [big, setBig] = useState(false), qty = cart.items.find((i) => i.p.id === p.id)?.qty ?? 0;
  const off = !p.in_stock || !p.shop_open;
  const buy = off ? <span className="chip bg-line/60 text-muted">{p.shop_open ? 'এখন নেই' : 'দোকান বন্ধ'}</span>
    : qty ? <Qty small qty={qty} set={(n) => add(p, n)} /> : <button data-guide="take" className="btn btn-main btn-sm" aria-label={p.name + ' ঝুড়িতে নিন'} onClick={() => add(p, 1)}>নিন</button>;
  return (
    <div className="card flex flex-col p-2.5">
      <button onClick={() => setBig(true)} className={`text-left ${off ? 'opacity-60' : ''}`}><Photo src={p.photo} alt={p.name} className="mb-2 aspect-square w-full" />
        <b className="line-clamp-2 leading-snug">{p.name}</b><span className="block text-[.95rem] text-muted">{unitText(p.unit)}</span></button>
      {showShop && <span className="truncate text-[.875rem] text-muted">{p.shop_name}</span>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-2"><b className="text-lg">{tk(p.price)}</b>{buy}</div>
      {big && <Sheet title={p.name} onClose={() => setBig(false)}><Photo src={p.photo} alt={p.name} className="mb-3 aspect-square w-full" />
        <div className="flex items-center justify-between"><span><b className="text-2xl">{tk(p.price)}</b> <span className="text-muted">{unitText(p.unit)}</span></span>{buy}</div>
        {showShop && <Link to={'/shop/' + p.shop_id} className="btn btn-line mt-4 w-full">{p.shop_name} এর সব পণ্য<ChevronRight className="size-5" /></Link>}</Sheet>}
    </div>
  );
}
export const Grid = ({ list, showShop }: { list: Product[]; showShop?: boolean }) => <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{list.map((p) => <ProductCard key={p.id} p={p} showShop={showShop} />)}</div>;

type ShopRow = Shop & { categories: { name: string } | null };
export function Home() {
  const { me, settings, cats, areas } = useApp(), app = useRelease('main'), [sp, setSp] = useSearchParams(), cart = useCart();
  const [q, setQ] = useState(sp.get('q') ?? ''), cat = Number(sp.get('cat')) || null, [term, setTerm] = useState(q), [lim, setLim] = useState(40);
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setSp((o) => { q.trim() ? o.set('q', q.trim()) : o.delete('q'); return o; }, { replace: true }); }, 300); return () => clearTimeout(t); }, [q]); // eslint-disable-line
  const setCat = (c: number | null) => { setLim(40); setSp((o) => { c ? o.set('cat', String(c)) : o.delete('cat'); return o; }, { replace: true }); };
  const list = useData(() => rpc<Product[]>('search_products', { q: term, cat, lim, near: me?.area_id ?? null }), [term, cat, lim, me?.area_id]);
  const shops = useData(() => rows<ShopRow[]>(sb.from('shops').select('*, categories(name)').order('is_open', { ascending: false }).order('name').limit(30)), []);
  const area = areas.find((a) => a.id === me?.area_id)?.name, browsing = !term && !cat, [more, setMore] = useState(false), [move, setMove] = useState(false), { act } = useAct();
  const active = cats.filter((c) => c.active), mine = areas.find((a) => a.id === me?.area_id)?.bazars ?? [];
  // Shops of my nearest bazar first
  const near = (s: ShopRow) => { const b = areas.find((a) => a.id === s.area_id)?.bazars ?? [], r = mine.findIndex((i) => b.includes(i)); return r < 0 ? 99 : r; };
  const shopList = [...(shops.data ?? [])].sort((a, b) => +b.is_open - +a.is_open || near(a) - near(b));
  return <>
    <HomeBar photo={me?.photo} name={me?.name ?? 'বাজার করুন ঘরে বসে'} sub={me ? <button onClick={() => setMove(true)} className="flex min-h-8 min-w-0 items-center gap-1 rounded-full bg-white px-3 text-[.95rem] font-semibold text-brand-btn"><MapPin className="size-4 shrink-0" /><span className="truncate">{area ?? 'এলাকা বাছুন'}</span><ChevronDown className="size-4 shrink-0" /></button>
      : <Link to="/login" className="flex min-h-8 items-center rounded-full bg-white px-4 text-[.95rem] font-semibold text-brand-btn">লগইন করুন</Link>}
      below={<div className="relative mt-4"><Search className="absolute left-3.5 top-3.5 size-5 text-[#566273]" /><input type="search" aria-label="পণ্য খুঁজুন" value={q} onChange={(e) => { setQ(e.target.value); setLim(40); }} placeholder="চাল, dim, আলু..." className="h-12 w-full rounded-xl bg-white pl-11 pr-12 text-lg text-[#1e293b] outline-offset-0 [&::-webkit-search-cancel-button]:hidden" />
        {q && <button aria-label="মুছুন" onClick={() => setQ('')} className="absolute right-1 top-1 grid size-10 place-items-center text-[#566273]"><X className="size-5" /></button>}{!q && <MicButton prompt="কী কিনবেন বলুন" onText={(t) => { setQ(t.replace(/[।.?!]+$/, '')); setLim(40); }} className="!absolute right-0.5 top-0.5 !text-[#047857]" />}</div>}>{!me && <LangChip className="bg-white/20 text-white" />}</HomeBar>
    <HomeBody>
    {settings.notice && <p className="mb-4 rounded-xl bg-warn-soft px-4 py-3 font-medium">{settings.notice}</p>}
    {!settings.app_open && <p className="mb-4 rounded-xl bg-bad-soft px-4 py-3 font-medium text-bad">এখন অর্ডার নেওয়া বন্ধ আছে। পণ্য দেখতে পারেন।</p>}
    <div className="mb-6 grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-8">{(more || active.length <= 8 ? active : [...active.slice(0, 7), ...active.slice(7).filter((c) => c.id === cat)]).map((c) => <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)} className="flex flex-col items-center gap-1.5">
      <span className={`grid size-15 place-items-center rounded-full ${cat === c.id ? 'bg-brand-btn text-white' : 'bg-brand-soft text-brand-ink'}`}><CatIcon name={c.icon} className="size-7" /></span><span className="text-center text-[.9rem] font-medium leading-tight">{c.name}</span></button>)}
      {active.length > 8 && <button onClick={() => setMore(!more)} aria-expanded={more} className="flex flex-col items-center gap-1.5"><span className="grid size-15 place-items-center rounded-full border border-line bg-card text-muted"><LayoutGrid className="size-6" /></span><span className="text-[.9rem] font-medium">{more ? 'কম দেখুন' : 'সব দেখুন'}</span></button>}</div>
    {browsing && !!shopList.length && <section className="mb-6"><h2 className="mb-2 text-lg">দোকান</h2><div className="no-bar -mx-4 flex gap-3 overflow-x-auto px-4">{shopList.map((s) => <Link key={s.id} to={'/shop/' + s.id} className="card w-40 shrink-0 p-2.5"><Photo src={s.photo} alt={s.name} className="mb-2 h-20 w-full" /><b className="block truncate">{s.name}</b><span className={`text-[.875rem] font-medium ${s.is_open ? 'text-good' : 'text-muted'}`}>{s.is_open ? 'খোলা' : 'বন্ধ'}, {areas.find((a) => a.id === s.area_id)?.name}</span></Link>)}</div></section>}
    <h2 className="mb-2 text-lg">{term ? `"${term}" এর ফল` : cat ? cats.find((c) => c.id === cat)?.name : 'পণ্য'}</h2>
    {list.error && !list.data ? <Failed error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : list.data.length ? <><Grid list={list.data} />{list.data.length >= lim && lim < 100 && <button className="btn btn-line mt-4 w-full" onClick={() => setLim(lim + 40)}>আরও দেখুন</button>}</>
      : <Empty icon={<PackageOpen className="size-8" />} title={browsing ? 'এখনো কোনো পণ্য নেই' : 'কিছু পাওয়া যায়নি'}>{browsing ? 'দোকানগুলো পণ্য তুললে এখানে দেখাবে।' : 'অন্য নামে বা ২-৩টি অক্ষর লিখে খুঁজুন।'}</Empty>}
    {isWeb && <footer className="mt-10 border-t border-line py-6 text-center text-muted">{app && <a className="btn btn-line mb-4" href={app.url}><Smartphone className="size-5" />Android অ্যাপ নামান</a>}<p>দোকান বা রাইডার হতে চাইলে অ্যাপ লাগবে।</p><p className="mt-1">Made by Tawhid Ahmed</p></footer>}
    {cart.items.length > 0 && <CartBar />}
    </HomeBody>
    {move && <PlaceSheet title="আপনার গ্রাম বা এলাকা" value={me?.area_id ? [me.area_id] : []} close={() => setMove(false)} set={([area_id]) => { setMove(false); act(async () => { const { error } = await sb.from('profiles').update({ area_id, lat: null, lng: null }).eq('id', me!.id); if (error) throw new Error(say(error)); }, 'এলাকা বদল হয়েছে'); }} />}
  </>;
}
function CartBar() {
  const c = useCart(); const n = c.items.reduce((a, i) => a + i.p.price * i.qty, 0);
  return <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.6rem+var(--sb))] z-20 mx-auto max-w-xl px-4 lg:bottom-4"><Link to="/cart" data-guide="basket" className="btn btn-main pointer-events-auto w-full justify-between shadow-lg"><span>{bn(c.items.length)}টি পণ্য, {tk(n)}</span><span className="flex items-center">ঝুড়ি দেখুন<ChevronRight /></span></Link></div>;
}

export function ShopPage() {
  const id = useParams().id!, { areas } = useApp(), cart = useCart();
  const s = useData(() => rows<Shop | null>(sb.from('shops').select().eq('id', id).maybeSingle()), [id]), list = useData(() => rpc<Product[]>('search_products', { shop: id, lim: 100 }), [id]);
  if (s.error && !s.data) return <Failed error={s.error} retry={s.reload} />;
  if (s.data === undefined) return <Loading />;
  if (!s.data) return <><Head title="দোকান" back /><Empty icon={<PackageOpen />} title="দোকানটি এখন নেই" /></>;
  return <><Head title={s.data.name} back />
    <div className="card mb-5 flex items-center gap-4 p-3"><Photo src={s.data.photo} alt={s.data.name} className="size-20" /><div><span className={`chip ${s.data.is_open ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad'}`}>{s.data.is_open ? 'খোলা আছে' : 'এখন বন্ধ'}</span><p className="mt-1 text-muted">{[s.data.address, areas.find((a) => a.id === s.data!.area_id)?.name].filter(Boolean).join(', ')}</p></div></div>
    {!list.data ? <Loading /> : list.data.length ? <Grid list={list.data} showShop={false} /> : <Empty icon={<PackageOpen />} title="এই দোকানে এখনো পণ্য নেই" />}
    {cart.items.length > 0 && <CartBar />}</>;
}

export function CartPage() {
  const cart = useCart(), { me, settings } = useApp(), go = useNavigate(), { busy, act } = useAct();
  const [areaPick, setArea] = useState<number | null>(null), [addr, setAddr] = useState<string | null>(null), [note, setNote] = useState(''), [pos, setPos] = useState<Pos | null>(me?.lat != null ? { lat: me.lat, lng: me.lng! } : null);
  const area = areaPick ?? me?.area_id ?? null, address = addr ?? [me?.holding && 'হোল্ডিং ' + me.holding, me?.address].filter(Boolean).join(', ');
  // Today's price, not the price from when it went into the basket
  const live = useData(async () => cart.shop ? rpc<Product[]>('search_products', { shop: cart.shop, lim: 100 }) : [], [cart.shop]);
  useEffect(() => { for (const i of cart.items) { const p = live.data?.find((x) => x.id === i.p.id); if (p && (p.price !== i.p.price || p.in_stock !== i.p.in_stock || p.shop_open !== i.p.shop_open)) { if (p.price !== i.p.price) toast(`${p.name} এর দাম এখন ${tk(p.price)}`); setQty(p, i.qty); } } }, [live.data]); // eslint-disable-line
  const fare = useData(async () => cart.shop && area ? rpc<number | null>('quote_fare', { p_shop: cart.shop, p_area: area, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null }) : null, [cart.shop, area, pos]);
  const kinds = useData(async () => cart.shop ? rpc<PayKind[]>('shop_pay_kinds', { p_shop: cart.shop }) : [], [cart.shop]);
  if (!cart.items.length) return <><Head title="ঝুড়ি" /><Empty icon={<ShoppingBasket className="size-8" />} title="ঝুড়ি খালি"><Link to="/" className="btn btn-main mt-4">বাজার করুন</Link></Empty></>;
  const total = cart.items.reduce((a, i) => a + i.p.price * i.qty, 0), gone = cart.items.some((i) => !i.p.in_stock), closed = cart.items.some((i) => i.p.shop_open === false);
  const order = () => act(async () => {
    const id = await rpc<number>('place_order', { p_shop: cart.shop, p_items: cart.items.map((i) => ({ id: i.p.id, qty: i.qty })), p_area: area, p_address: address, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_note: note || null, p_expect: total + fare.data! });
    clearCart(); go('/order/' + id, { replace: true });
  });
  return <><Head title="ঝুড়ি">{fare.data != null && <Listen className="!size-11" text={`মোট ${tk(total + fare.data)}। ভাড়া ${tk(fare.data)}। ঠিকানা দেখে নিচে "অর্ডার করুন" চাপুন। টাকা পরে দেবেন।`} />}<button className="btn-sm btn text-bad" onClick={async () => { if (await confirm('ঝুড়ি খালি করবেন?', '', 'খালি করুন', true)) clearCart(); }}>খালি করুন</button></Head>
    <Link to={'/shop/' + cart.shop} className="mb-2 flex items-center font-semibold text-brand-ink">{cart.shop_name}<ChevronRight className="size-5" /></Link>
    <div className="card mb-5 divide-y divide-line">{cart.items.map(({ p, qty }) => <div key={p.id} className="flex items-center gap-3 p-3"><Photo src={p.photo} alt={p.name} className="size-14 shrink-0" /><div className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="text-muted">{tk(p.price)}, {unitText(p.unit)}</span>{!p.in_stock && <span className="block font-semibold text-bad">এখন নেই, বাদ দিন</span>}</div><Qty small qty={qty} set={(n) => setQty(p, n)} /></div>)}</div>
    {!me ? <div className="card p-5 text-center"><h2 className="text-lg">অর্ডার করতে অ্যাকাউন্ট লাগবে</h2><p className="mb-4 text-muted">নাম, নম্বর আর ঠিকানা দিলেই হবে।</p><Link to="/join/customer" className="btn btn-main w-full">অ্যাকাউন্ট খুলুন</Link><Link to="/login" className="btn btn-line mt-3 w-full">লগইন করুন</Link></div> : <>
      <h2 className="mb-2 text-lg">কোথায় পৌঁছাবে</h2>
      <div className="card mb-5 space-y-4 p-4">
        <PlaceField label="গ্রাম বা এলাকা" value={area ? [area] : []} set={([a]) => { setArea(a); if (a !== me.area_id) setPos(null); }} />
        <Field label="ঠিকানা"><textarea className="input" rows={2} maxLength={300} value={address} onChange={(e) => setAddr(e.target.value)} /></Field>
        <PinField guide="pin" label="বাড়ির জায়গা" value={pos} set={setPos} near={area} hint="দিলে রাইডার সহজে খুঁজে পাবে, ভাড়াও দূরত্ব ধরে হবে।" />
        <Field label="দোকানকে কিছু বলবেন?"><input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="যেমন: পাকা দেখে দেবেন" /></Field>
      </div>
      <div className="card mb-4 space-y-1.5 p-4"><Line a="পণ্যের দাম" b={tk(total)} /><Line a="রিকশা ভাড়া" b={fare.data == null ? '...' : tk(fare.data)} />{fare.data != null && isEvening(settings) && <p className="text-muted">সন্ধ্যার বাড়তি {tk(settings.evening_add)} সহ</p>}<div className="border-t border-line pt-2 text-xl"><Line a={<b>মোট</b>} b={<b>{fare.data == null ? '...' : tk(total + fare.data)}</b>} /></div>{fare.data === null && area ? <p className="font-semibold text-bad">এই জায়গার ভাড়া এখনো ঠিক হয়নি। ওপরে "ম্যাপে দেখাই" চেপে বাড়ির জায়গা দেখালে দূরত্ব ধরে ভাড়া হবে।</p> : <p className="text-muted">জিনিস হাতে পেয়ে রাইডারকে নগদ দেবেন।{!!kinds.data?.length && ` চাইলে দোকান অর্ডার নেওয়ার পর ${kinds.data.map((k) => payName[k]).join(', ')} দিয়েও দিতে পারবেন।`}</p>}</div>
      <Go data-guide="order" busy={busy} className="btn-main w-full text-lg" disabled={gone || closed || !settings.app_open || !area || address.trim().length < 3 || fare.data == null} onClick={order}>{closed ? 'দোকান এখন বন্ধ' : 'অর্ডার করুন'}</Go></>}
  </>;
}
export const Line = ({ a, b }: { a: React.ReactNode; b: React.ReactNode }) => <div className="flex justify-between gap-4"><span>{a}</span><span className="text-right">{b}</span></div>;

export const OrderRow = ({ o, who }: { o: Order; who: string }) => <Link to={'/order/' + o.id} className="card flex items-center gap-3 p-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="truncate text-lg">{who}</b><span className={`chip ${tone(o.status)}`}>{statusText[o.status]}</span></div><span className="text-muted">#{bd(o.id)}, {day(o.created_at)}</span></div><b className="text-lg">{tk(o.items_total + o.fare)}</b><ChevronRight className="shrink-0 text-muted" /></Link>;

/** Puts the products of an old order back in the basket, at today's price */
export async function reorder(id: number) {
  const o = await rpc<OrderFull>('get_order', { o: id }), now = await rpc<Product[]>('search_products', { shop: o.shop_id, lim: 100 });
  const items = o.items.flatMap((i) => { const p = now.find((x) => x.id === i.product_id && x.in_stock); return p ? [{ p, qty: i.qty }] : []; });
  if (!items.length) throw new Error('এই পণ্যগুলো এখন নেই');
  fillCart(o.shop_id, o.shop_name, items);
  if (items.length < o.items.length) toast('কিছু পণ্য এখন নেই', 'বাকিগুলো ঝুড়িতে নেওয়া হয়েছে');
}
export function MyOrders() {
  const { me } = useApp(), go = useNavigate(), { act, busy } = useAct();
  const d = useData(async () => me ? rows<Order[]>(sb.from('orders').select().eq('customer_id', me.id).order('id', { ascending: false }).limit(60)) : [], [me?.id], 20000);
  const run = d.data?.filter((o) => !o.closed_at) ?? [], old = d.data?.filter((o) => o.closed_at) ?? [];
  return <><Head title="আমার অর্ডার" />
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<ReceiptText className="size-8" />} title="এখনো অর্ডার করেননি"><Link to="/" className="btn btn-main mt-4">বাজার করুন</Link></Empty> : <>
      {!!run.length && <section className="mb-6 space-y-3"><h2 className="text-lg">চলছে</h2>{run.map((o) => <OrderRow key={o.id} o={o} who={o.shop_name} />)}</section>}
      {!!old.length && <section className="space-y-3"><h2 className="text-lg">আগের অর্ডার</h2>{old.map((o) => <div key={o.id}><OrderRow o={o} who={o.shop_name} />{o.status === 'delivered' && <button disabled={busy} className="flex items-center gap-2 px-4 py-2 font-semibold text-brand-ink" onClick={() => act(async () => { await reorder(o.id); go('/cart'); })}><RotateCcw className="size-4" />আবার অর্ডার করুন</button>}</div>)}</section>}</>}
  </>;
}
