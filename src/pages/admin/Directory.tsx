import { isEn } from '../../lang';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileSpreadsheet, LayoutList, MapPin, Table2, UsersRound, X } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useAct, useApp, useData } from '../../lib/app';
import { accText, accTone, bd, bn, tk } from '../../lib/format';
import { csv, saveFile, xlsx, type Cell } from '../../lib/sheet';
import type { Status } from '../../lib/types';
import { Empty, Failed, Go, Head, Loading, Photo, Tabs, toast } from '../../ui/kit';
import { PlaceSheet } from '../../ui/place';
import { UserDetail } from './Users';

type Kind = 'seller' | 'rider' | 'customer';
export interface Person {
  id: string; name: string; phone: string; photo: string | null; status: Status; created_at: string; warnings: number; nid: string | null; shop_name: string | null; shop_photo: string | null; is_open: boolean | null;
  vehicle: string | null; online: boolean; place: string | null; union_name: string | null; full_address: string | null; bazars: string[] | null; orders: number; done: number; failed: number; money: number; last_order: string | null;
}
interface Page { total: number; money: number; done: number; rows: Person[] }
type Col = { id: string; t: string; sort?: string; right?: boolean; v: (p: Person) => React.ReactNode; x: (p: Person) => Cell };
const date = (t: string) => new Date(t).toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }), iso = (t: string) => new Date(+new Date(t) + 6 * 3600e3).toISOString().slice(0, 10);
const state: Col = { id: 'status', t: 'অবস্থা', sort: 'status', v: (p) => <span className={`chip ${accTone[p.status]}`}>{accText[p.status]}</span>, x: (p) => accText[p.status] };
const phone: Col = { id: 'phone', t: 'ফোন', sort: 'phone', v: (p) => <span className="select-all whitespace-nowrap">{bd(p.phone)}</span>, x: (p) => p.phone };
const joined: Col = { id: 'joined', t: 'যোগ দিয়েছে', sort: 'created_at', v: (p) => <span className="whitespace-nowrap">{date(p.created_at)}</span>, x: (p) => iso(p.created_at) };
const num = (id: string, t: string, sort: string, get: (p: Person) => number, money = false): Col => ({ id, t, sort, right: true, v: (p) => <span className={`whitespace-nowrap tabular-nums ${money ? 'font-bold' : ''}`}>{money ? tk(get(p)) : bn(get(p))}</span>, x: get });
const face = (p: Person, k: Kind) => <Photo round={k !== 'seller'} src={k === 'seller' ? p.shop_photo ?? p.photo : p.photo} alt={(k === 'seller' && p.shop_name) || p.name} className="size-10 shrink-0" />;
const cols: Record<Kind, Col[]> = {
  seller: [{ id: 'shop', t: 'দোকান', v: (p) => <span className="flex items-center gap-3">{face(p, 'seller')}<b className="min-w-28">{p.shop_name}</b></span>, x: (p) => p.shop_name }, { id: 'name', t: 'মালিক', sort: 'name', v: (p) => p.name, x: (p) => p.name }, phone,
    { id: 'place', t: 'বাজার বা গ্রাম', sort: 'place', v: (p) => p.place, x: (p) => p.place }, state, num('done', 'শেষ হওয়া অর্ডার', 'done', (p) => p.done), num('failed', 'বাতিল', 'failed', (p) => p.failed), num('money', 'মোট বিক্রি', 'money', (p) => p.money, true), joined],
  rider: [{ id: 'name', t: 'নাম', sort: 'name', v: (p) => <span className="flex items-center gap-3">{face(p, 'rider')}<b className="min-w-24">{p.name}</b></span>, x: (p) => p.name }, phone, { id: 'nid', t: 'NID', v: (p) => <span className="select-all whitespace-nowrap">{p.nid ? bd(p.nid) : '-'}</span>, x: (p) => p.nid }, state,
    { id: 'zone', t: 'কোন বাজারে', v: (p) => <span className="block min-w-32">{p.bazars?.join(', ') || '-'}</span>, x: (p) => p.bazars?.join(', ') }, { id: 'online', t: 'অনলাইন', sort: 'online', v: (p) => <span className={`font-semibold ${p.online ? 'text-good' : 'text-muted'}`}>{p.online ? 'আছেন' : 'নেই'}</span>, x: (p) => (p.online ? 'আছেন' : 'নেই') },
    num('done', 'ডেলিভারি', 'done', (p) => p.done), num('money', 'মোট ভাড়া', 'money', (p) => p.money, true), joined],
  customer: [{ id: 'name', t: 'নাম', sort: 'name', v: (p) => <span className="flex items-center gap-3">{face(p, 'customer')}<b className="min-w-24">{p.name}</b></span>, x: (p) => p.name }, phone, { id: 'place', t: 'গ্রাম', sort: 'place', v: (p) => p.place, x: (p) => p.place }, { id: 'address', t: 'ঠিকানা', v: (p) => <span className="block min-w-36 max-w-64">{p.full_address ?? '-'}</span>, x: (p) => p.full_address },
    { id: 'bazar', t: 'কাছের বাজার', v: (p) => p.bazars?.[0] ?? '-', x: (p) => p.bazars?.[0] }, num('orders', 'মোট অর্ডার', 'done', (p) => p.orders), num('money', 'মোট কেনাকাটা', 'money', (p) => p.money, true), num('failed', 'বাতিল', 'failed', (p) => p.failed), joined],
};
const title: Record<Kind, string> = { seller: 'দোকান', rider: 'রাইডার', customer: 'কাস্টমার' }, moneyText: Record<Kind, string> = { seller: 'মোট বিক্রি', rider: 'মোট ভাড়া', customer: 'মোট কেনাকাটা' };
const SIZE = 50;

/** Everybody in one table, like a spreadsheet: sort by a heading, filter, open a row, take it to Excel */
export function Directory() {
  const { areas } = useApp(), { act, busy } = useAct(), [kind, setKind] = useState<Kind>('seller'), [q, setQ] = useState(''), [term, setTerm] = useState(''), [status, setStatus] = useState(''), [area, setArea] = useState<number | null>(null), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [sort, setSort] = useState<{ by: string; desc: boolean }>({ by: 'created_at', desc: true }), [page, setPage] = useState(0), [pick, setPick] = useState(false), [open, setOpen] = useState<string | null>(null), [cards, setCards] = useState(() => localStorage.getItem('sodai-cards') !== '0' && innerWidth < 700);
  useEffect(() => { const t = setTimeout(() => { setTerm(q); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  const p = { q: term, status: status || null, area, from: from || null, to: to || null, sort: sort.by, desc: sort.desc };
  const d = useData(() => rpc<Page>('admin_directory', { p_role: kind, p: { ...p, limit: SIZE, offset: page * SIZE } }), [kind, term, status, area, from, to, sort, page], 60000), rows = d.data?.rows ?? [], c = cols[kind], total = d.data?.total ?? 0, last = Math.max(0, Math.ceil(total / SIZE) - 1);
  const by = (s: string) => { setSort((o) => ({ by: s, desc: o.by === s ? !o.desc : !['name', 'place', 'status', 'phone'].includes(s) })); setPage(0); };
  const save = (as: 'xlsx' | 'csv') => act(async () => {
    const all = await rpc<Page>('admin_directory', { p_role: kind, p: { ...p, limit: 5000 } }), head = c.map((x) => x.t + (x.id === 'money' ? ' (টাকা)' : '')), body = all.rows.map((r) => c.map((x) => x.x(r))), name = `Sodai-${kind}-${iso(new Date().toISOString())}.${as}`;
    const where = await saveFile(name, as === 'xlsx' ? xlsx(title[kind], head, body) : csv(head, body), as === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv');
    toast(`${bn(all.rows.length)} জনের তালিকা সেভ হয়েছে`, `${name}, ${where} ফোল্ডারে`);
  });
  const filtered = !!(status || area || from || to || term);
  return <><Head title="সবার তালিকা"><Go busy={busy} className="btn-main btn-sm" onClick={() => save('xlsx')}><FileSpreadsheet className="size-5" />Excel</Go><Go busy={busy} className="btn-line btn-sm" onClick={() => save('csv')}>CSV</Go></Head>
    <Tabs value={kind} set={(k) => { setKind(k); setPage(0); setSort({ by: 'created_at', desc: true }); setStatus(''); }} items={[['seller', 'দোকান'], ['rider', 'রাইডার'], ['customer', 'কাস্টমার']]} />
    <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1fr_1fr_1fr_1fr]"><input type="search" className="input col-span-2 md:col-span-1" aria-label="তালিকায় খুঁজুন" placeholder="নাম, ফোন, দোকান বা গ্রাম" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="input flex items-center gap-2 text-left" onClick={() => setPick(true)}><MapPin className="size-4 shrink-0 text-brand-ink" /><span className="truncate">{area ? areas.find((a) => a.id === area)?.name : 'সব জায়গা'}</span></button>
      <select className="input" aria-label="অবস্থা" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">সব অবস্থা</option>{Object.entries(accText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input type="date" className="input" aria-label="কবে থেকে যোগ দিয়েছে" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /><input type="date" className="input" aria-label="কবে পর্যন্ত যোগ দিয়েছে" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></div>
    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2"><span><b>{bn(total)}</b> জন</span><span>{moneyText[kind]} <b>{tk(d.data?.money ?? 0)}</b></span>{filtered && <button className="flex min-h-10 items-center gap-1 font-semibold text-brand-ink" onClick={() => { setQ(''); setStatus(''); setArea(null); setFrom(''); setTo(''); setPage(0); }}><X className="size-4" />ফিল্টার মুছুন</button>}
      <button className="btn btn-line btn-sm ml-auto lg:hidden" onClick={() => { setCards(!cards); localStorage.setItem('sodai-cards', cards ? '0' : '1'); }}>{cards ? <><Table2 className="size-5" />টেবিল</> : <><LayoutList className="size-5" />কার্ড</>}</button></div>
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !rows.length ? <Empty icon={<UsersRound className="size-8" />} title="কেউ নেই">{filtered && 'ফিল্টার বদলে দেখুন।'}</Empty>
      : cards ? <><select className="input mb-3" aria-label="কীভাবে সাজাবেন" value={sort.by} onChange={(e) => by(e.target.value)}>{c.filter((x) => x.sort).map((x) => <option key={x.id} value={x.sort}>{x.t} দিয়ে সাজান</option>)}</select>
        <div className="space-y-3">{rows.map((r) => <button key={r.id} onClick={() => setOpen(r.id)} className="card w-full p-4 text-left"><span className="flex items-center gap-3">{face(r, kind)}<span className="min-w-0 flex-1"><b className="block truncate">{r.shop_name ?? r.name}</b><span className="block truncate text-muted">{r.shop_name ? r.name + ', ' : ''}{bd(r.phone)}</span></span>{state.v(r)}</span>
          <span className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center"><span><b className="block">{bn(r.done)}</b><span className="text-sm text-muted">শেষ</span></span><span><b className="block">{bn(r.failed)}</b><span className="text-sm text-muted">বাতিল</span></span><span><b className="block">{tk(r.money)}</b><span className="text-sm text-muted">{moneyText[kind]}</span></span></span></button>)}</div></>
      : <div className="card overflow-auto lg:max-h-[calc(100dvh-19rem)]"><table className="w-full border-collapse text-left text-[.95rem]"><thead className="sticky top-0 z-10 bg-brand-soft"><tr><th className="w-10 px-3 py-2.5 text-right font-normal text-muted">#</th>{c.map((x) => <th key={x.id} aria-sort={sort.by === x.sort ? (sort.desc ? 'descending' : 'ascending') : undefined} className={`whitespace-nowrap px-3 ${x.right ? 'text-right' : ''}`}>{x.sort ? <button className={`inline-flex min-h-11 items-center gap-1 font-bold ${sort.by === x.sort ? 'text-brand-ink' : ''}`} onClick={() => by(x.sort!)}>{x.t}{sort.by === x.sort && (sort.desc ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />)}</button> : x.t}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id} tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.id)} className="cursor-pointer border-t border-line hover:bg-brand-soft/60"><td className="px-3 py-2 text-right tabular-nums text-muted">{bn(page * SIZE + i + 1)}</td>{c.map((x) => <td key={x.id} className={`px-3 py-2 ${x.right ? 'text-right' : ''}`}>{x.v(r)}</td>)}</tr>)}</tbody></table></div>}
    {last > 0 && <div className="mt-4 flex items-center justify-center gap-4"><button aria-label="আগের পাতা" disabled={!page} className="btn btn-line btn-sm" onClick={() => setPage(page - 1)}><ChevronLeft /></button><span>{bn(page + 1)} / {bn(last + 1)}</span><button aria-label="পরের পাতা" disabled={page >= last} className="btn btn-line btn-sm" onClick={() => setPage(page + 1)}><ChevronRight /></button></div>}
    {pick && <PlaceSheet title="কোন বাজার বা গ্রাম" value={area ? [area] : []} close={() => setPick(false)} set={([a]) => { setPick(false); setArea(a); setPage(0); }} />}
    {open && <UserDetail id={open} close={() => setOpen(null)} />}</>;
}
