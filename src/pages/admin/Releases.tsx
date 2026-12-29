import { useState } from 'react';
import { PackageCheck, Upload } from 'lucide-react';
import { rows, rpc, sb } from '../../lib/api';
import { useAct, useData } from '../../lib/app';
import { bd, bn, day, digits } from '../../lib/format';
import type { Release } from '../../lib/types';
import { confirm, Empty, Failed, Field, Go, Head, Loading, Spin, Switch, toast } from '../../ui/kit';

const names = { main: 'Sodai অ্যাপ', admin: 'অ্যাডমিন অ্যাপ (ফোন)', pc: 'অ্যাডমিন প্রোগ্রাম (কম্পিউটার)' };
export function Releases() {
  const d = useData(() => rows<Release[]>(sb.from('app_releases').select().order('created_at', { ascending: false }).limit(60)), []), { act, busy } = useAct(), [up, setUp] = useState(false);
  const empty = { app: 'main' as Release['app'], code: '', version: '', notes: '', url: '', required: false }, [f, setF] = useState(empty), set = (v: Partial<typeof empty>) => setF((o) => ({ ...o, ...v }));
  const send = async (file: File) => {
    if (!f.code) return toast('আগে ভার্সন নম্বর লিখুন', '', undefined, true); if (file.size > 50e6) return toast('ফাইলটা ৫০ MB এর বেশি', 'অন্য কোথাও রেখে লিংক দিন', undefined, true);
    setUp(true); const path = `${f.app}-${f.code}-${Date.now()}.${file.name.split('.').pop()!.toLowerCase()}`;
    const { error } = await sb.storage.from('releases').upload(path, file, { contentType: file.name.endsWith('.apk') ? 'application/vnd.android.package-archive' : 'application/octet-stream' }); setUp(false);
    if (error) return toast('ফাইল আপলোড হয়নি। আবার চেষ্টা করুন', '', undefined, true); set({ url: sb.storage.from('releases').getPublicUrl(path).data.publicUrl }); toast('ফাইল উঠেছে', 'এবার "সবাইকে জানান" চাপুন');
  };
  const go = async () => { if (await confirm(`${names[f.app]} ${bd(f.version)} সবাইকে জানাবেন?`, f.required ? 'এটা জরুরি আপডেট। ইনস্টল না করলে অ্যাপ চলবে না, তবে চলমান অর্ডার শেষ করতে পারবে।' : 'সবাই অ্যাপে আপডেটের কথা দেখবে।', 'জানান')) { const ok = await act(async () => { await rpc('admin_publish', { p_app: f.app, p_code: Number(f.code), p_version: f.version, p_notes: f.notes, p_url: f.url, p_required: f.required }); return true; }, 'সবাইকে জানানো হয়েছে'); if (ok) setF(empty); } };
  return <><Head title="অ্যাপের ভার্সন" /><form className="card mb-6 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); go(); }}><h2 className="text-lg">নতুন ভার্সন দিন</h2>
    <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]"><Field label="কোন অ্যাপ"><select className="input" value={f.app} onChange={(e) => set({ app: e.target.value as Release['app'], url: '' })}>{Object.entries(names).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="নম্বর (code)"><input className="input" inputMode="numeric" value={f.code} onChange={(e) => set({ code: digits(e.target.value).slice(0, 6) })} /></Field><Field label="ভার্সন"><input className="input" value={f.version} maxLength={20} placeholder="2.0.1" onChange={(e) => set({ version: e.target.value })} /></Field></div>
    <Field label="কী কী বদলেছে" hint="প্রতি লাইনে একটা"><textarea className="input" rows={3} maxLength={1000} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
    <div><span className="mb-1 block font-semibold">ফাইল বা লিংক</span><div className="grid gap-3 sm:grid-cols-[auto_1fr]">{f.app !== 'pc' && <label className="btn btn-line cursor-pointer">{up ? <Spin className="size-5" /> : <Upload className="size-5" />}APK তুলুন<input type="file" accept=".apk" className="sr-only" disabled={up} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) send(x); }} /></label>}<input className={`input ${f.app === 'pc' ? 'sm:col-span-2' : ''}`} aria-label="ডাউনলোড লিংক" value={f.url} onChange={(e) => set({ url: e.target.value.trim() })} placeholder="https://" /></div>{f.app === 'pc' && <p className="mt-1 text-muted">.exe ৫০ MB এর বড়, তাই GitHub Release বা Google Drive এ রেখে লিংক দিন।</p>}</div>
    <div className="flex items-center justify-between gap-3"><span><b className="block">জরুরি আপডেট</b><span className="text-muted">ইনস্টল না করলে অ্যাপ আর চলবে না। চলমান অর্ডার থাকলে আগে সেটা শেষ করতে পারবে।</span></span><Switch label="জরুরি আপডেট" on={f.required} set={(required) => set({ required })} /></div>
    <Go busy={busy} className="btn-main w-full" disabled={!f.code || !f.version.trim() || !f.url.startsWith('https://') || up}>সবাইকে জানান</Go></form>
    {d.error && !d.data ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Loading /> : !d.data.length ? <Empty icon={<PackageCheck className="size-8" />} title="এখনো কোনো ভার্সন দেওয়া হয়নি" /> : <div className="card divide-y divide-line">{d.data.map((r) => <div key={r.app + r.code} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><b className="block">{names[r.app]} {bd(r.version)}{r.required && <span className="chip ml-2 bg-warn-soft text-warn">জরুরি</span>}</b><span className="text-muted">নম্বর {bn(r.code)}, {day(r.created_at)}</span>{r.notes && <p className="whitespace-pre-line">{r.notes}</p>}</div><Go busy={busy} className="btn-bad btn-sm" onClick={async () => { if (await confirm('এই ভার্সন তুলে নেবেন?', 'যারা এখনো নেয়নি তারা আর দেখবে না।', 'তুলে নিন', true)) act(() => rpc('admin_unpublish', { p_app: r.app, p_code: r.code }), 'তুলে নেওয়া হয়েছে'); }}>তুলে নিন</Go></div>)}</div>}</>;
}
