import { useState } from 'react';
import { MapPin, Pencil, Plus } from 'lucide-react';
import { sb, say } from '../../lib/api';
import { useAct, useApp } from '../../lib/app';
import { digits, en, phoneOf, tk } from '../../lib/format';
import type { Area, Category, Settings } from '../../lib/types';
import { CatIcon, iconNames } from '../../ui/art';
import { Field, Go, Head, Sheet, Switch } from '../../ui/kit';

export function Places() {
  const { areas, cats } = useApp(), [a, setA] = useState<Partial<Area> | null>(null), [c, setC] = useState<Partial<Category> | null>(null);
  return <><Head title="এলাকা ও ধরন" />
    <section className="mb-8"><div className="mb-2 flex items-center justify-between"><h2 className="text-lg">এলাকা</h2><button className="btn btn-main btn-sm" onClick={() => setA({ fare: 20, active: true })}><Plus className="size-5" />নতুন এলাকা</button></div>
      <div className="card divide-y divide-line">{areas.map((x) => <button key={x.id} onClick={() => setA(x)} className="flex w-full items-center gap-3 p-4 text-left"><MapPin className="text-nil-ink" /><span className="flex-1"><b>{x.name}</b>{!x.active && <span className="text-bad"> (বন্ধ)</span>}</span><span className="text-muted">ভাড়া {tk(x.fare)}</span><Pencil className="size-4 text-muted" /></button>)}</div></section>
    <section><div className="mb-2 flex items-center justify-between"><h2 className="text-lg">দোকান ও পণ্যের ধরন</h2><button className="btn btn-main btn-sm" onClick={() => setC({ icon: 'package', keywords: '', active: true, needs_review: false, sort: cats.length + 1 })}><Plus className="size-5" />নতুন ধরন</button></div>
      <div className="card divide-y divide-line">{cats.map((x) => <button key={x.id} onClick={() => setC(x)} className="flex w-full items-center gap-3 p-4 text-left"><CatIcon name={x.icon} className="size-6 text-nil-ink" /><span className="flex-1"><b>{x.name}</b>{!x.active && <span className="text-bad"> (বন্ধ)</span>}</span>{x.needs_review && <span className="chip bg-warn-soft">অনুমোদন লাগে</span>}<Pencil className="size-4 text-muted" /></button>)}</div></section>
    {a && <EditArea x={a} close={() => setA(null)} />}{c && <EditCat x={c} close={() => setC(null)} />}</>;
}
function useSave(table: string, close: () => void) {
  const { act, busy } = useAct();
  return { busy, save: async (id: number | undefined, row: object) => { const ok = await act(async () => { const { error } = id ? await sb.from(table).update(row).eq('id', id) : await sb.from(table).insert(row); if (error) throw new Error(error.code === '23505' ? 'এই নাম আগে থেকেই আছে' : say(error)); return true; }, 'সেভ হয়েছে'); if (ok) close(); } };
}
const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => <div className="flex items-center justify-between gap-3"><span className="font-semibold">{label}</span><Switch label={label} on={on} set={set} /></div>;
function EditArea({ x, close }: { x: Partial<Area>; close: () => void }) {
  const [f, setF] = useState(x), { busy, save } = useSave('areas', close);
  return <Sheet title={x.id ? 'এলাকা বদলান' : 'নতুন এলাকা'} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(x.id, { name: f.name!.trim(), fare: f.fare ?? 0, active: f.active }); }}>
    <Field label="নাম"><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="রিকশা ভাড়া (টাকা)" hint="কাস্টমার লোকেশন না দিলে এই ভাড়া ধরা হবে"><input className="input" inputMode="numeric" value={f.fare ?? ''} onChange={(e) => setF({ ...f, fare: Number(digits(e.target.value).slice(0, 4)) })} /></Field>
    <Toggle label="চালু" on={!!f.active} set={(active) => setF({ ...f, active })} /><Go busy={busy} className="btn-main w-full" disabled={(f.name ?? '').trim().length < 2}>সেভ করুন</Go></form></Sheet>;
}
function EditCat({ x, close }: { x: Partial<Category>; close: () => void }) {
  const [f, setF] = useState(x), { busy, save } = useSave('categories', close);
  return <Sheet title={x.id ? 'ধরন বদলান' : 'নতুন ধরন'} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(x.id, { name: f.name!.trim(), icon: f.icon, keywords: f.keywords, active: f.active, needs_review: f.needs_review, sort: f.sort }); }}>
    <Field label="নাম"><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <fieldset><legend className="mb-1 font-semibold">আইকন</legend><div className="flex flex-wrap gap-2">{iconNames.map((n) => <button type="button" key={n} aria-label={n} aria-pressed={f.icon === n} onClick={() => setF({ ...f, icon: n })} className={`grid size-11 place-items-center rounded-lg ${f.icon === n ? 'bg-nil text-white' : 'bg-nil-soft text-nil-ink'}`}><CatIcon name={n} /></button>)}</div></fieldset>
    <Field label="খোঁজার শব্দ" hint="ইংরেজি বা Banglish নাম, ফাঁকা দিয়ে আলাদা"><input className="input" value={f.keywords ?? ''} onChange={(e) => setF({ ...f, keywords: e.target.value })} /></Field>
    <Toggle label="প্রতিটি পণ্যে অনুমোদন লাগবে" on={!!f.needs_review} set={(needs_review) => setF({ ...f, needs_review })} /><Toggle label="চালু" on={!!f.active} set={(active) => setF({ ...f, active })} />
    <Go busy={busy} className="btn-main w-full" disabled={(f.name ?? '').trim().length < 2}>সেভ করুন</Go></form></Sheet>;
}

export function AppSettings() {
  const { settings } = useApp(), { act, busy } = useAct(), [f, setF] = useState<Settings>(settings), [words, setWords] = useState(settings.banned_words.join(', '));
  const set = (v: Partial<Settings>) => setF((o) => ({ ...o, ...v })), tier = (i: number, v: object) => set({ commission: f.commission.map((t, k) => (k === i ? { ...t, ...v } : t)) });
  type NumKey = 'fare_base' | 'fare_per_km' | 'fare_min' | 'accept_minutes' | 'delivery_minutes' | 'warn_limit' | 'apk_version';
  const num = (k: NumKey, label: string, hint?: string) => <Field label={label} hint={hint}><input className="input" inputMode="numeric" value={f[k]} onChange={(e) => set({ [k]: Number(digits(e.target.value).slice(0, 5)) })} /></Field>;
  const n = (v: number, on: (n: number) => void, label: string) => <input aria-label={label} className="input" inputMode="numeric" value={v} onChange={(e) => on(Number(digits(e.target.value).slice(0, 6)))} />;
  const save = () => act(async () => {
    const [a, b] = f.commission; if (!(a.upto! > 0 && b.upto! > a.upto!)) throw new Error('কমিশনের ধাপ ছোট থেকে বড় হতে হবে');
    if (f.accept_minutes < 1 || f.accept_minutes > 60) throw new Error('গ্রহণের সময় ১ থেকে ৬০ মিনিট'); if (f.delivery_minutes < 10 || f.delivery_minutes > 600) throw new Error('ডেলিভারির সময় ১০ থেকে ৬০০ মিনিট'); if (f.warn_limit < 1 || f.warn_limit > 20) throw new Error('সতর্কতার সীমা ১ থেকে ২০');
    for (const p of [f.bkash_number, f.support_phone]) if (p && !/^01[3-9]\d{8}$/.test(p)) throw new Error('ফোন নম্বর ঠিক নেই'); if (f.apk_url && !f.apk_url.startsWith('https://')) throw new Error('APK লিংক https:// দিয়ে শুরু হবে');
    const { error } = await sb.from('app_settings').update({ ...f, banned_words: words.split(',').map((w) => w.trim()).filter(Boolean) }).eq('id', true); if (error) throw new Error(say(error));
  }, 'নিয়ম সেভ হয়েছে');
  return <><Head title="নিয়ম" /><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <section className="card space-y-4 p-5"><Toggle label="অ্যাপে অর্ডার নেওয়া চালু" on={f.app_open} set={(app_open) => set({ app_open })} /><Field label="সবার জন্য নোটিশ" hint="খালি রাখলে দেখাবে না"><input className="input" value={f.notice} maxLength={200} onChange={(e) => set({ notice: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="সাহায্যের ফোন নম্বর"><input className="input" inputMode="numeric" value={f.support_phone} onChange={(e) => set({ support_phone: phoneOf(e.target.value) })} /></Field><Field label="টাকা নেওয়ার বিকাশ নম্বর"><input className="input" inputMode="numeric" value={f.bkash_number} onChange={(e) => set({ bkash_number: phoneOf(e.target.value) })} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">ভাড়া</h2><p className="mb-4 text-muted">লোকেশন থাকলে: শুরুর ভাড়া + প্রতি কিমি ভাড়া। না থাকলে এলাকার ভাড়া।</p><div className="grid grid-cols-3 gap-3">{num('fare_base', 'শুরুতে')}{num('fare_per_km', 'প্রতি কিমি')}{num('fare_min', 'কমপক্ষে')}</div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">কমিশন</h2><p className="mb-4 text-muted">পণ্যের দামের ওপর, সেলারের ওয়ালেট থেকে কাটে।</p><div className="space-y-3">{f.commission.map((t, i) => <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3"><div>{t.upto != null ? n(t.upto, (v) => tier(i, { upto: v }), 'কত টাকা পর্যন্ত') : <span className="font-medium">এর বেশি হলে</span>}</div><span className="text-muted">{t.upto != null ? 'টাকা পর্যন্ত' : 'কমিশন'}</span>{n(t.fee, (v) => tier(i, { fee: v }), 'কমিশন')}</div>)}</div>
      <div className="mt-4"><Field label="ওয়ালেট কত মাইনাস হলে অর্ডার বন্ধ" hint="যেমন -50"><input className="input" value={f.wallet_floor} onChange={(e) => { const v = en(e.target.value).replace(/[^\d]/g, ''); set({ wallet_floor: v ? -Number(v) : 0 }); }} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-4 text-lg">সময় ও শাস্তি</h2><div className="grid gap-4 sm:grid-cols-3">{num('accept_minutes', 'দোকান গ্রহণের সময় (মিনিট)')}{num('delivery_minutes', 'ডেলিভারির সময় (মিনিট)')}{num('warn_limit', 'কয় সতর্কতায় বন্ধ')}</div><div className="mt-4"><Field label="নিষিদ্ধ শব্দ" hint="কমা দিয়ে আলাদা। এই শব্দ থাকলে পণ্য তোলা যাবে না"><textarea className="input" rows={3} value={words} onChange={(e) => setWords(e.target.value)} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">নতুন APK</h2><p className="mb-4 text-muted">নতুন ভার্সনের নম্বর আর ডাউনলোড লিংক দিলে সবার অ্যাপে আপডেটের কথা দেখাবে।</p><div className="grid gap-4 sm:grid-cols-[1fr_3fr]">{num('apk_version', 'ভার্সন নম্বর')}<Field label="ডাউনলোড লিংক"><input className="input" value={f.apk_url} onChange={(e) => set({ apk_url: e.target.value.trim() })} placeholder="https://" /></Field></div></section>
    <Go busy={busy} className="btn-main w-full">সেভ করুন</Go></form></>;
}
