import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, BadgeCheck, MapPin, Merge, Plus, Store, X } from 'lucide-react';
import { findPlaces } from '../../../shared/geo';
import { rpc } from '../../lib/api';
import { useAct, useApp } from '../../lib/app';
import { bn, digits, tk } from '../../lib/format';
import type { Area } from '../../lib/types';
import { confirm, Empty, Field, Go, Head, Sheet, Switch, Tabs } from '../../ui/kit';
import { PinField, placeSub, PlaceSheet } from '../../ui/place';

const kinds = { bazar: 'বাজার', village: 'গ্রাম', para: 'পাড়া / মহল্লা', landmark: 'পরিচিত জায়গা' };
export const Verified = ({ on }: { on: boolean }) => on ? <span className="chip bg-good-soft text-good"><BadgeCheck className="size-4" />যাচাই হয়েছে</span> : <span className="chip bg-warn-soft text-warn">যাচাই হয়নি</span>;

export function Places() {
  const { areas } = useApp(), [q, setQ] = useState(''), [tab, setTab] = useState<'todo' | 'all' | 'bazar' | 'nofare'>('todo'), [un, setUn] = useState(''), [edit, setEdit] = useState<Partial<Area> | null>(null), [n, setN] = useState(50), { act, busy } = useAct();
  const unions = useMemo(() => [...new Set(areas.map((a) => a.union_name).filter(Boolean))], [areas]), todo = areas.filter((a) => !a.verified).length, name = (i: number) => areas.find((a) => a.id === i)?.name;
  const list = findPlaces(areas.filter((a) => (tab === 'all' || (tab === 'todo' ? !a.verified : tab === 'bazar' ? a.kind === 'bazar' : a.fare == null)) && (!un || a.union_name === un)), q, 999);
  const verify = (a: Area) => act(() => rpc('admin_save_place', { p: { ...a, verified: true } }), a.name + ' যাচাই হয়েছে');
  return <><Head title="গ্রাম ও বাজার"><button className="btn btn-main btn-sm" onClick={() => setEdit({ kind: 'village', active: true, verified: true, fare: null, aliases: [], bazars: [], union_name: un })}><Plus className="size-5" />নতুন</button></Head>
    <p className="mb-4 text-muted">কোন গ্রাম কোন বাজারের কাছে, এটা খসড়া। মিলিয়ে দেখে "যাচাই" চাপুন। বাকি {bn(todo)}টি।</p>
    <div className="mb-4 grid gap-3 sm:grid-cols-[2fr_1fr]"><input type="search" className="input" aria-label="গ্রাম বা বাজার খুঁজুন" placeholder="বাংলা বা English নামে খুঁজুন" value={q} onChange={(e) => { setQ(e.target.value); setN(50); }} />
      <select className="input" aria-label="ইউনিয়ন" value={un} onChange={(e) => setUn(e.target.value)}><option value="">সব ইউনিয়ন</option>{unions.map((u) => <option key={u}>{u}</option>)}</select></div>
    <Tabs value={tab} set={(v) => { setTab(v); setN(50); }} items={[['todo', 'যাচাই বাকি', todo], ['all', 'সব'], ['bazar', 'বাজার'], ['nofare', 'ভাড়া ঠিক হয়নি']]} />
    {!list.length ? <Empty icon={<MapPin className="size-8" />} title="এখানে কিছু নেই" /> : <div className="card divide-y divide-line">{list.slice(0, n).map((a) => <div key={a.id} className="flex items-center gap-3 p-3 sm:p-4">
      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEdit(a)}><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink">{a.kind === 'bazar' ? <Store className="size-5" /> : <MapPin className="size-5" />}</span>
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b>{a.name}</b><Verified on={a.verified} />{!a.active && <span className="chip bg-bad-soft text-bad">বন্ধ</span>}</span>
          <span className="block text-[.95rem] text-muted">{[placeSub(a), a.fare == null ? 'ভাড়া ঠিক হয়নি' : 'ভাড়া ' + tk(a.fare)].filter(Boolean).join(', ')}</span>{a.kind !== 'bazar' && <span className="block text-[.95rem]">কাছের বাজার: {a.bazars.map(name).join(', ') || 'নেই'}</span>}</span></button>
      {!a.verified && <Go busy={busy} className="btn-line btn-sm shrink-0" onClick={() => verify(a)}>যাচাই</Go>}</div>)}</div>}
    {list.length > n && <button className="btn btn-line mt-4 w-full" onClick={() => setN(n + 100)}>আরও {bn(list.length - n)}টি আছে, দেখুন</button>}
    {edit && <Edit x={edit} unions={unions} close={() => setEdit(null)} />}</>;
}

function Edit({ x, unions, close }: { x: Partial<Area>; unions: string[]; close: () => void }) {
  const { areas } = useApp(), { act, busy } = useAct(), [f, setF] = useState(x), [al, setAl] = useState((x.aliases ?? []).join(', ')), [pick, setPick] = useState<'' | 'bazar' | 'merge'>(''), set = (v: Partial<Area>) => setF((o) => ({ ...o, ...v }));
  const baz = (f.bazars ?? []).filter((i) => i !== x.id), name = (i: number) => areas.find((a) => a.id === i)?.name, move = (i: number, d: number) => { const b = [...baz]; [b[i], b[i + d]] = [b[i + d], b[i]]; set({ bazars: b }); };
  const text = (k: 'name' | 'name_en' | 'ward' | 'note', label: string, hint?: string) => <Field label={label} hint={hint}><input className="input" value={f[k] ?? ''} maxLength={k === 'note' ? 300 : 80} onChange={(e) => set({ [k]: e.target.value })} /></Field>;
  return <Sheet wide title={x.id ? x.name! : 'নতুন গ্রাম বা বাজার'} onClose={close}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await act(async () => { await rpc('admin_save_place', { p: { ...f, bazars: baz, aliases: al.split(',').map((s) => s.trim()).filter(Boolean) } }); return true; }, 'সেভ হয়েছে'); if (ok) close(); }}>
    <div className="grid gap-4 sm:grid-cols-2">{text('name', 'নাম (বাংলা)')}{text('name_en', 'নাম (English)')}
      <Field label="ধরন"><select className="input" value={f.kind} onChange={(e) => set({ kind: e.target.value as Area['kind'] })}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="ইউনিয়ন / পৌরসভা"><input className="input" list="unions" value={f.union_name ?? ''} onChange={(e) => set({ union_name: e.target.value })} /><datalist id="unions">{unions.map((u) => <option key={u} value={u} />)}</datalist></Field>
      {text('ward', 'ওয়ার্ড')}<Field label="রিকশা ভাড়া (টাকা)" hint="খালি মানে এখনো ঠিক হয়নি"><input className="input" inputMode="numeric" value={f.fare ?? ''} onChange={(e) => { const d = digits(e.target.value).slice(0, 4); set({ fare: d ? Number(d) : null }); }} /></Field></div>
    <Field label="আর যে যে নামে বা বানানে খোঁজে" hint="কমা দিয়ে আলাদা"><input className="input" value={al} onChange={(e) => setAl(e.target.value)} /></Field>
    <div><span className="mb-1 block font-semibold">কাছের বাজার, সবচেয়ে কাছেরটা ওপরে</span><div className="space-y-2">{baz.map((b, i) => <div key={b} className="flex items-center gap-1 rounded-xl border border-line pl-3"><b className="w-6">{bn(i + 1)}</b><span className="flex-1">{name(b)}</span>
      <button type="button" aria-label="ওপরে" disabled={!i} className="grid size-11 place-items-center disabled:opacity-30" onClick={() => move(i, -1)}><ArrowUp className="size-5" /></button><button type="button" aria-label="নিচে" disabled={i === baz.length - 1} className="grid size-11 place-items-center disabled:opacity-30" onClick={() => move(i, 1)}><ArrowDown className="size-5" /></button><button type="button" aria-label="বাদ" className="grid size-11 place-items-center text-bad" onClick={() => set({ bazars: baz.filter((j) => j !== b) })}><X className="size-5" /></button></div>)}</div>
      <button type="button" className="btn btn-line btn-sm mt-2" onClick={() => setPick('bazar')}><Plus className="size-5" />বাজার যোগ করুন</button></div>
    <PinField label="ম্যাপে জায়গা" near={f.id ?? null} value={f.lat != null ? { lat: f.lat, lng: f.lng! } : null} set={(p) => set({ lat: p?.lat ?? null, lng: p?.lng ?? null })} />
    {text('note', 'নোট')}
    {([['verified', 'যাচাই হয়েছে'], ['active', 'চালু, সবাই দেখতে পাবে']] as const).map(([k, l]) => <div key={k} className="flex items-center justify-between"><span className="font-semibold">{l}</span><Switch label={l} on={!!f[k]} set={(v) => set({ [k]: v })} /></div>)}
    <Go busy={busy} className="btn-main w-full" disabled={(f.name ?? '').trim().length < 2}>সেভ করুন</Go>
    {x.id && <button type="button" className="flex w-full items-center justify-center gap-2 py-2 font-semibold text-brand-ink" onClick={() => setPick('merge')}><Merge className="size-5" />আরেকটির সাথে এক করে দিন</button>}</form>
    {pick === 'bazar' && <PlaceSheet only="bazar" title="বাজার বাছুন" value={[]} close={() => setPick('')} set={([b]) => { setPick(''); if (!baz.includes(b) && b !== x.id) set({ bazars: [...baz, b] }); }} />}
    {pick === 'merge' && <PlaceSheet title={`${x.name} কোনটার সাথে এক হবে?`} value={[]} close={() => setPick('')} set={async ([to]) => { setPick(''); if (to === x.id) return; if (await confirm(`${x.name} মুছে ${name(to)} এর সাথে এক হবে`, 'এই গ্রামের সব মানুষ, দোকান আর অর্ডার সেখানে চলে যাবে। পুরোনো নামেও খুঁজে পাওয়া যাবে। এটা আর আলাদা করা যাবে না।', 'এক করুন', true)) { const ok = await act(async () => { await rpc('admin_merge_places', { p_from: x.id, p_to: to }); return true; }, 'এক করা হয়েছে'); if (ok) close(); } }} />}
  </Sheet>;
}
