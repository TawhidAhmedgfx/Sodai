import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { sb, say } from '../../lib/api';
import { useAct, useApp } from '../../lib/app';
import { bn, digits, en, phoneOf } from '../../lib/format';
import type { Category, Settings } from '../../lib/types';
import { CatIcon, iconNames } from '../../ui/art';
import { Field, Go, Head, Sheet, Switch } from '../../ui/kit';

export function Categories() {
  const { cats } = useApp(), [c, setC] = useState<Partial<Category> | null>(null);
  return <><Head title="দোকান ও পণ্যের ধরন"><button className="btn btn-main btn-sm" onClick={() => setC({ icon: 'package', keywords: '', active: true, needs_review: false, sort: cats.length + 1 })}><Plus className="size-5" />নতুন</button></Head>
    <div className="card divide-y divide-line">{cats.map((x) => <button key={x.id} onClick={() => setC(x)} className="flex w-full items-center gap-3 p-4 text-left"><CatIcon name={x.icon} className="size-6 text-brand-ink" /><span className="flex-1"><b>{x.name}</b>{!x.active && <span className="text-bad"> (বন্ধ)</span>}</span>{x.needs_review && <span className="chip bg-warn-soft text-warn">অনুমোদন লাগে</span>}<Pencil className="size-4 text-muted" /></button>)}</div>
    {c && <EditCat x={c} close={() => setC(null)} />}</>;
}
function useSave(table: string, close: () => void) {
  const { act, busy } = useAct();
  return { busy, save: async (id: number | undefined, row: object) => { const ok = await act(async () => { const { error } = id ? await sb.from(table).update(row).eq('id', id) : await sb.from(table).insert(row); if (error) throw new Error(error.code === '23505' ? 'এই নাম আগে থেকেই আছে' : say(error)); return true; }, 'সেভ হয়েছে'); if (ok) close(); } };
}
const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => <div className="flex items-center justify-between gap-3"><span className="font-semibold">{label}</span><Switch label={label} on={on} set={set} /></div>;
function EditCat({ x, close }: { x: Partial<Category>; close: () => void }) {
  const [f, setF] = useState(x), { busy, save } = useSave('categories', close);
  return <Sheet title={x.id ? 'ধরন বদলান' : 'নতুন ধরন'} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(x.id, { name: f.name!.trim(), icon: f.icon, keywords: f.keywords, active: f.active, needs_review: f.needs_review, sort: f.sort }); }}>
    <Field label="নাম"><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <fieldset><legend className="mb-1 font-semibold">আইকন</legend><div className="flex flex-wrap gap-2">{iconNames.map((n) => <button type="button" key={n} aria-label={n} aria-pressed={f.icon === n} onClick={() => setF({ ...f, icon: n })} className={`grid size-11 place-items-center rounded-lg ${f.icon === n ? 'bg-brand-btn text-white' : 'bg-brand-soft text-brand-ink'}`}><CatIcon name={n} /></button>)}</div></fieldset>
    <Field label="খোঁজার শব্দ" hint="ইংরেজি বা Banglish নাম, ফাঁকা দিয়ে আলাদা"><input className="input" value={f.keywords ?? ''} onChange={(e) => setF({ ...f, keywords: e.target.value })} /></Field>
    <Toggle label="প্রতিটি পণ্যে অনুমোদন লাগবে" on={!!f.needs_review} set={(needs_review) => setF({ ...f, needs_review })} /><Toggle label="চালু" on={!!f.active} set={(active) => setF({ ...f, active })} />
    <Go busy={busy} className="btn-main w-full" disabled={(f.name ?? '').trim().length < 2}>সেভ করুন</Go></form></Sheet>;
}

export function AppSettings() {
  const { settings } = useApp(), { act, busy } = useAct(), [f, setF] = useState<Settings>(settings), [words, setWords] = useState(settings.banned_words.join(', '));
  const set = (v: Partial<Settings>) => setF((o) => ({ ...o, ...v })), tier = (i: number, v: object) => set({ commission: f.commission.map((t, k) => (k === i ? { ...t, ...v } : t)) });
  type NumKey = 'fare_base' | 'fare_per_km' | 'fare_min' | 'accept_minutes' | 'delivery_minutes' | 'warn_limit' | 'apk_version' | 'evening_from' | 'evening_to' | 'evening_add' | 'rider_max';
  const num = (k: NumKey, label: string, hint?: string) => <Field label={label} hint={hint}><input className="input" inputMode="numeric" value={f[k]} onChange={(e) => set({ [k]: Number(digits(e.target.value).slice(0, 5)) })} /></Field>;
  const n = (v: number, on: (n: number) => void, label: string) => <input aria-label={label} className="input" inputMode="numeric" value={v} onChange={(e) => on(Number(digits(e.target.value).slice(0, 6)))} />;
  const save = () => act(async () => {
    const [a, b] = f.commission; if (!(a.upto! > 0 && b.upto! > a.upto!)) throw new Error('কমিশনের ধাপ ছোট থেকে বড় হতে হবে');
    if (f.accept_minutes < 1 || f.accept_minutes > 60) throw new Error('গ্রহণের সময় ১ থেকে ৬০ মিনিট'); if (f.delivery_minutes < 10 || f.delivery_minutes > 600) throw new Error('ডেলিভারির সময় ১০ থেকে ৬০০ মিনিট'); if (f.warn_limit < 1 || f.warn_limit > 20) throw new Error('সতর্কতার সীমা ১ থেকে ২০');
    if (f.evening_from > 23 || f.evening_to > 23) throw new Error('সন্ধ্যার সময় ০ থেকে ২৩ এর মধ্যে'); if (f.evening_add > 500) throw new Error('সন্ধ্যার বাড়তি ৫০০ টাকার কম'); if (f.rider_max < 1 || f.rider_max > 5) throw new Error('এক রাইডার একসাথে ১ থেকে ৫টা অর্ডার'); if (f.fare_tiers.some((t) => !t.name.trim())) throw new Error('ভারী পণ্যের ধাপের নাম লিখুন');
    for (const p of [f.bkash_number, f.support_phone]) if (p && !/^01[3-9]\d{8}$/.test(p)) throw new Error('ফোন নম্বর ঠিক নেই'); if (f.apk_url && !f.apk_url.startsWith('https://')) throw new Error('APK লিংক https:// দিয়ে শুরু হবে');
    const { error } = await sb.from('app_settings').update({ ...f, banned_words: words.split(',').map((w) => w.trim()).filter(Boolean) }).eq('id', true); if (error) throw new Error(say(error));
  }, 'নিয়ম সেভ হয়েছে');
  return <><Head title="নিয়ম" /><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <section className="card space-y-4 p-5"><Toggle label="অ্যাপে অর্ডার নেওয়া চালু" on={f.app_open} set={(app_open) => set({ app_open })} /><Field label="সবার জন্য নোটিশ" hint="খালি রাখলে দেখাবে না"><input className="input" value={f.notice} maxLength={200} onChange={(e) => set({ notice: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="সাহায্যের ফোন নম্বর"><input className="input" inputMode="numeric" value={f.support_phone} onChange={(e) => set({ support_phone: phoneOf(e.target.value) })} /></Field><Field label="টাকা নেওয়ার বিকাশ নম্বর"><input className="input" inputMode="numeric" value={f.bkash_number} onChange={(e) => set({ bkash_number: phoneOf(e.target.value) })} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">ভাড়া</h2><p className="mb-4 text-muted">লোকেশন থাকলে: শুরুর ভাড়া + প্রতি কিমি ভাড়া। না থাকলে এলাকার ভাড়া।</p><div className="grid grid-cols-3 gap-3">{num('fare_base', 'শুরুতে')}{num('fare_per_km', 'প্রতি কিমি')}{num('fare_min', 'কমপক্ষে')}</div>
      <h3 className="mb-1 mt-6">সন্ধ্যার বাড়তি</h3><p className="mb-3 text-muted">২৪ ঘণ্টার হিসাবে লিখুন। ১৮ মানে সন্ধ্যা ৬টা, ৫ মানে ভোর ৫টা। বাড়তি ০ দিলে বন্ধ।</p><div className="grid grid-cols-3 gap-3">{num('evening_from', 'কয়টা থেকে')}{num('evening_to', 'কয়টা পর্যন্ত')}{num('evening_add', 'বাড়তি টাকা')}</div>
      <h3 className="mb-1 mt-6">ভারী পণ্যের বাড়তি</h3><p className="mb-3 text-muted">অর্ডার নেওয়ার সময় দোকানদার এগুলো থেকে বাছতে পারে। কাস্টমার রাজি হলে তবেই যোগ হয়।</p><div className="space-y-3">{f.fare_tiers.map((t, i) => <div key={i} className="grid grid-cols-[2fr_1fr] gap-3"><input aria-label={`ধাপ ${bn(i + 1)} এর নাম`} className="input" maxLength={40} value={t.name} onChange={(e) => set({ fare_tiers: f.fare_tiers.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />{n(t.add, (add) => set({ fare_tiers: f.fare_tiers.map((x, k) => (k === i ? { ...x, add } : x)) }), `ধাপ ${bn(i + 1)} এর বাড়তি টাকা`)}</div>)}</div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">কমিশন</h2><p className="mb-4 text-muted">পণ্যের দামের ওপর, সেলারের ওয়ালেট থেকে কাটে।</p><Toggle label="কমিশন ও ওয়ালেট চালু" on={f.wallet_enabled} set={(wallet_enabled) => set({ wallet_enabled })} />{!f.wallet_enabled && <p className="mt-2 rounded-xl bg-good-soft px-4 py-3 font-medium text-good">এখন সবার জন্য ফ্রি। কমিশন কাটে না, ব্যালেন্সের জন্য কোনো দোকান বন্ধ হয় না, ওয়ালেট কেউ দেখে না।</p>}<div className={`mt-4 space-y-3 ${f.wallet_enabled ? '' : 'opacity-50'}`}>{f.commission.map((t, i) => <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3"><div>{t.upto != null ? n(t.upto, (v) => tier(i, { upto: v }), 'কত টাকা পর্যন্ত') : <span className="font-medium">এর বেশি হলে</span>}</div><span className="text-muted">{t.upto != null ? 'টাকা পর্যন্ত' : 'কমিশন'}</span>{n(t.fee, (v) => tier(i, { fee: v }), 'কমিশন')}</div>)}</div>
      <div className="mt-4"><Field label="ওয়ালেট কত মাইনাস হলে অর্ডার বন্ধ" hint="যেমন -50"><input className="input" value={f.wallet_floor} onChange={(e) => { const v = en(e.target.value).replace(/[^\d]/g, ''); set({ wallet_floor: v ? -Number(v) : 0 }); }} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-4 text-lg">সময় ও শাস্তি</h2><div className="grid gap-4 sm:grid-cols-3">{num('accept_minutes', 'দোকান গ্রহণের সময় (মিনিট)')}{num('delivery_minutes', 'ডেলিভারির সময় (মিনিট)')}{num('warn_limit', 'কয় সতর্কতায় বন্ধ')}{num('rider_max', 'এক রাইডার একসাথে কয়টা অর্ডার')}</div><div className="mt-4"><Field label="নিষিদ্ধ শব্দ" hint="কমা দিয়ে আলাদা। এই শব্দ থাকলে পণ্য তোলা যাবে না"><textarea className="input" rows={3} value={words} onChange={(e) => setWords(e.target.value)} /></Field></div></section>
    <section className="card p-5"><h2 className="mb-1 text-lg">নতুন APK</h2><p className="mb-4 text-muted">নতুন ভার্সনের নম্বর আর ডাউনলোড লিংক দিলে সবার অ্যাপে আপডেটের কথা দেখাবে।</p><div className="grid gap-4 sm:grid-cols-[1fr_3fr]">{num('apk_version', 'ভার্সন নম্বর')}<Field label="ডাউনলোড লিংক"><input className="input" value={f.apk_url} onChange={(e) => set({ apk_url: e.target.value.trim() })} placeholder="https://" /></Field></div></section>
    <Go busy={busy} className="btn-main w-full">সেভ করুন</Go></form></>;
}
