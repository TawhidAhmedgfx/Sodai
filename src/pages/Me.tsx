import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronRight, KeyRound, Languages, LogOut, MapPin, Phone, QrCode, Store, UserRound } from 'lucide-react';
import { account, rows, rpc, sb, say, useSession_ } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { accText, accTone, bd, bdText, bn, day, digits, phoneOf, roleText } from '../lib/format';
import { confirm, Empty, Field, Go, Head, PickPhoto, Sheet, Switch } from '../ui/kit';
import { Rickshaw } from '../ui/art';
import { PinField, PlaceField } from '../ui/place';
import { restartGuide } from '../ui/guide';
import { hasVoice, say as speak } from '../lib/voice';
import { Bg, isApp } from '../lib/native';
import { UpdateCheck } from '../ui/update';
import { PaySetup } from '../ui/pay';
import { LangPick } from '../ui/easy';

export function News() {
  const { notes, readAll } = useApp(), [fresh] = useState(() => new Set(notes.filter((n) => !n.read).map((n) => n.id)));
  useEffect(() => { readAll(); }, [readAll, notes.length]);
  return <><Head title="খবর" />{!notes.length ? <Empty icon={<Bell className="size-8" />} title="এখনো কোনো খবর নেই" /> : <div className="card divide-y divide-line">{notes.map((n) => { const body = <><b className="flex items-center gap-2">{fresh.has(n.id) && <span className="size-2.5 rounded-full bg-brand-btn" />}{bdText(n.title)}</b>{n.body && <span className="block">{bdText(n.body)}</span>}<span className="text-[.95rem] text-muted">{day(n.created_at)}</span></>;
    return n.order_id ? <Link key={n.id} to={'/order/' + n.order_id} className="block p-4">{body}</Link> : <div key={n.id} className="p-4">{body}</div>; })}</div>}</>;
}

export function Me({ admin }: { admin?: boolean }) {
  const { me, settings, prefs, setPrefs, logout } = useApp(), go = useNavigate(), { act, busy } = useAct(), [open, setOpen] = useState('');
  const item = (icon: React.ReactNode, text: string, on: () => void) => <button onClick={on} className="flex w-full items-center gap-3 p-4 text-left font-medium"><span className="text-brand-ink">{icon}</span><span className="flex-1">{text}</span><ChevronRight className="text-muted" /></button>;
  return <><Head title={admin ? 'আমার সেটিংস' : 'আমি'} />
    {me ? <div className="card mb-5 flex items-center gap-4 p-4"><PickPhoto round uid={me.id} src={me.photo} label={me.name} onDone={(photo) => act(async () => { const { error } = await sb.from('profiles').update({ photo }).eq('id', me.id); if (error) throw new Error(say(error)); }, 'ছবি বদল হয়েছে')} /><div className="min-w-0"><h2 className="text-xl">{me.name}</h2><p className="text-muted">{bd(me.phone)}</p><div className="mt-1 flex flex-wrap gap-1.5"><span className="chip bg-brand-soft text-brand-ink">{roleText[me.role]}</span>{me.status !== 'active' && <span className={`chip ${accTone[me.status]}`}>{accText[me.status]}</span>}{me.warnings > 0 && <span className="chip bg-bad-soft text-bad">সতর্কতা {bn(me.warnings)}/{bn(settings.warn_limit)}</span>}</div></div></div>
      : <div className="card mb-5 p-5 text-center"><Rickshaw className="mx-auto mb-3 w-28 text-ink" /><h2 className="mb-4 text-lg">অর্ডার করতে অ্যাকাউন্ট খুলুন</h2><Link to="/join" className="btn btn-main w-full">নতুন অ্যাকাউন্ট</Link><Link to="/login" className="btn btn-line mt-3 w-full">লগইন করুন</Link></div>}
    {me && <div className="card mb-5 divide-y divide-line">
      {item(<Bell />, 'খবর', () => go('/news'))}      {item(<UserRound />, 'নাম, ঠিকানা ও নম্বর', () => setOpen('profile'))}{me.role === 'seller' && item(<Store />, 'দোকানের তথ্য', () => setOpen('shop'))}{me.role === 'seller' && item(<QrCode />, 'টাকা নেওয়ার নম্বর ও QR', () => setOpen('pay'))}{me.role === 'rider' && item(<MapPin />, 'কোন কোন বাজারে কাজ করি', () => setOpen('areas'))}{item(<KeyRound />, 'PIN বদলান', () => setOpen('pin'))}</div>}
    <h2 className="mb-2 text-lg">অ্যাপ সেটিংস</h2>
    <div className="card mb-5 divide-y divide-line">
      <div className="p-4"><p className="mb-2 flex items-center gap-2 font-medium"><Languages className="size-5 text-brand-ink" />ভাষা / Language</p><LangPick /></div>
      <div className="p-4"><p className="mb-2 font-medium">থিম</p><div className="grid grid-cols-3 gap-2">{([['auto', 'ফোনের মতো'], ['light', 'আলো'], ['dark', 'অন্ধকার']] as const).map(([v, t]) => <button key={v} aria-pressed={prefs.theme === v} className={`btn btn-sm ${prefs.theme === v ? 'btn-on' : 'btn-line'}`} onClick={() => setPrefs({ theme: v })}>{t}</button>)}</div></div>
      <div className="p-4"><p className="mb-2 font-medium">লেখার সাইজ</p><div className="grid grid-cols-3 gap-2">{([[15, 'ছোট'], [16, 'মাঝারি'], [18, 'বড়']] as const).map(([v, t]) => <button key={v} aria-pressed={prefs.size === v} className={`btn btn-sm ${prefs.size === v ? 'btn-on' : 'btn-line'}`} onClick={() => setPrefs({ size: v })}>{t}</button>)}</div></div>
      <div className="flex items-center justify-between p-4"><span className="font-medium">খবর এলে শব্দ</span><Switch label="খবর এলে শব্দ" on={prefs.sound} set={(sound) => setPrefs({ sound })} /></div>
      {me && me.role !== 'admin' && <VoiceGuide />}
      <UpdateCheck />
      {settings.support_phone && <a href={'tel:' + settings.support_phone} className="flex items-center gap-3 p-4 font-medium"><Phone className="text-brand-ink" /><span className="flex-1">সাহায্য লাগলে ফোন করুন</span><span className="text-muted">{bd(settings.support_phone)}</span></a>}
    </div>
    {me && <Go busy={busy} className="btn-bad w-full" onClick={async () => { if (await confirm('লগআউট করবেন?', '', 'লগআউট', true)) { await logout(); go('/'); } }}><LogOut className="size-5" />লগআউট</Go>}
    <p className="mt-6 text-center text-muted">Sodai {bd(__VERSION__)}<br />Made by Tawhid Ahmed</p>
    {open === 'profile' && <EditProfile close={() => setOpen('')} />}{open === 'shop' && <EditShop close={() => setOpen('')} />}{open === 'areas' && <EditAreas close={() => setOpen('')} />}{open === 'pay' && <PaySetup close={() => setOpen('')} />}{open === 'pin' && <EditPin close={() => setOpen('')} />}
  </>;
}

function VoiceGuide() {
  const { me, prefs, setPrefs } = useApp(), on = prefs.voice ?? true, can = useData(hasVoice, []).data;
  const text = { customer: 'আপনার অর্ডার রাস্তায় আছে', seller: 'নতুন অর্ডার এসেছে', rider: 'ডেলিভারির ডাক এসেছে', admin: '' }[me!.role];
  return <><div className="p-4"><div className="flex items-center justify-between gap-3"><span className="font-medium">মুখে বলে জানাবে</span><Switch label="মুখে বলে জানাবে" on={on} set={(voice) => setPrefs({ voice })} /></div>
    {on && can === false && <p className="mt-2 rounded-xl bg-warn-soft px-4 py-3">এই ফোনে বাংলা কণ্ঠ নেই, তাই শুধু শব্দ হবে।{isApp && <button className="block min-h-11 font-semibold text-brand-ink" onClick={() => Bg.getVoice()}>বাংলা কণ্ঠ নামান</button>}</p>}
    {on && can && <button className="mt-1 min-h-11 font-semibold text-brand-ink" onClick={() => speak(text)}>শুনে দেখুন</button>}</div>
    <div className="p-4"><div className="flex items-center justify-between gap-3"><span className="font-medium">ধাপে ধাপে শেখাবে</span><Switch label="ধাপে ধাপে শেখাবে" on={prefs.guide} set={(guide) => { if (guide) restartGuide(); setPrefs({ guide }); }} /></div><p className="mt-1 text-muted">এরপর কোথায় চাপতে হবে, তীর দিয়ে দেখাবে।</p></div></>;
}

function EditProfile({ close }: { close: () => void }) {
  const { me } = useApp(), { act, busy } = useAct(), locked = ['seller', 'rider'].includes(me!.role) && me!.status !== 'pending';
  const [f, setF] = useState({ name: me!.name, phone2: me!.phone2 ?? '', father_name: me!.father_name ?? '', local_name: me!.local_name ?? '', holding: me!.holding ?? '', address: me!.address ?? '', area_id: me!.area_id, lat: me!.lat, lng: me!.lng });
  const t = (k: 'name' | 'father_name' | 'local_name' | 'holding' | 'address', label: string, hint?: string) => <Field label={label} hint={hint}><input className="input" disabled={k === 'name' && locked} value={f[k]} maxLength={k === 'address' ? 300 : 80} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return <Sheet title="আমার তথ্য" onClose={close}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await act(async () => { if (f.phone2 && !/^01[3-9]\d{8}$/.test(f.phone2)) throw new Error('দ্বিতীয় নম্বর ঠিক নেই'); if (f.name.trim().length < 2) throw new Error('নাম লিখুন');
    const { error } = await sb.from('profiles').update({ ...f, name: f.name.trim(), phone2: f.phone2 || null, father_name: f.father_name || null, local_name: f.local_name || null, holding: f.holding || null, address: f.address || null }).eq('id', me!.id); if (error) throw new Error(say(error)); return true; }, 'তথ্য সেভ হয়েছে'); if (ok) close(); }}>
    {t('name', 'নাম', locked ? 'নাম বদলাতে অ্যাডমিনকে জানান' : undefined)}<Field label="মোবাইল নম্বর" hint="এই নম্বর দিয়ে লগইন হয়, তাই বদলানো যায় না"><input className="input" disabled value={bd(me!.phone)} /></Field><Field label="আরেকটি নম্বর"><input className="input" inputMode="numeric" value={f.phone2} onChange={(e) => setF({ ...f, phone2: phoneOf(e.target.value) })} /></Field>
    {me!.role !== 'admin' && <PlaceField label="গ্রাম বা এলাকা" value={f.area_id ? [f.area_id] : []} set={([area_id]) => setF({ ...f, area_id })} />}
    {me!.role === 'customer' && <>{t('address', 'পুরো ঠিকানা')}<PinField label="বাড়ির জায়গা" near={f.area_id} value={f.lat != null ? { lat: f.lat, lng: f.lng! } : null} set={(p) => setF({ ...f, lat: p?.lat ?? null, lng: p?.lng ?? null })} />{t('holding', 'হোল্ডিং নম্বর')}{t('father_name', 'বাবার নাম')}{t('local_name', 'এলাকায় যে নামে চেনে')}</>}
    <Go busy={busy} className="btn-main w-full">সেভ করুন</Go></form></Sheet>;
}
function EditShop({ close }: { close: () => void }) {
  const { shop, cats } = useApp(), { act, busy } = useAct(), [f, setF] = useState(shop!);
  return <Sheet title="দোকানের তথ্য" onClose={close}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await act(async () => { const { name, address, area_id, category_id, photo, lat, lng } = f; if (name.trim().length < 2) throw new Error('দোকানের নাম লিখুন'); const { error } = await sb.from('shops').update({ name: name.trim(), address, area_id, category_id, photo, lat, lng }).eq('id', f.id); if (error) throw new Error(say(error)); return true; }, 'দোকানের তথ্য সেভ হয়েছে'); if (ok) close(); }}>
    <div className="text-center"><PickPhoto uid={f.id} src={f.photo} label="দোকানের ছবি" onDone={(photo) => setF((o) => ({ ...o, photo }))} /></div>
    <Field label="দোকানের নাম"><input className="input" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="ধরন"><select className="input" value={f.category_id} onChange={(e) => setF({ ...f, category_id: Number(e.target.value) })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <PlaceField label="কোন বাজারে বা এলাকায়" value={[f.area_id]} set={([area_id]) => setF({ ...f, area_id })} />
    <Field label="ঠিকানা"><input className="input" value={f.address ?? ''} maxLength={300} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
    <PinField label="দোকানের জায়গা" near={f.area_id} value={f.lat != null ? { lat: f.lat, lng: f.lng! } : null} set={(p) => setF((o) => ({ ...o, lat: p?.lat ?? null, lng: p?.lng ?? null }))} />
    <Go busy={busy} className="btn-main w-full">সেভ করুন</Go></form></Sheet>;
}
function EditAreas({ close }: { close: () => void }) {
  const { me } = useApp(), { act, busy } = useAct(), [pick, setPick] = useState<number[] | null>(null);
  const d = useData(() => rows<{ area_id: number }[]>(sb.from('rider_areas').select('area_id').eq('rider_id', me!.id)), []), on = pick ?? d.data?.map((x) => x.area_id) ?? [];
  return <Sheet title="কোন কোন বাজারে কাজ করবেন" onClose={close}><div className="mb-5"><PlaceField many only="bazar" label="বাজার" value={on} set={setPick} hint="এই বাজারের দোকান থেকে ডাক আসবে" /></div>
    <Go busy={busy} className="btn-main w-full" disabled={!on.length || !d.data} onClick={async () => { await act(() => rpc('set_rider_areas', { p_areas: on }), 'এলাকা সেভ হয়েছে'); close(); }}>সেভ করুন</Go></Sheet>;
}
function EditPin({ close }: { close: () => void }) {
  const { act, busy } = useAct(), [a, setA] = useState(''), [b, setB] = useState(''), [c, setC] = useState('');
  const f = (label: string, v: string, set: (s: string) => void, ac: string) => <Field label={label}><input className="input" type="password" inputMode="numeric" autoComplete={ac} value={v} onChange={(e) => set(digits(e.target.value).slice(0, 6))} /></Field>;
  return <Sheet title="PIN বদলান" onClose={close}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await act(async () => { if (b !== c) throw new Error('দুই ঘরে নতুন PIN এক হয়নি'); const r = await account({ action: 'change_pin', pin: a, new_pin: b }); await useSession_(r.session); return true; }, 'PIN বদল হয়েছে'); if (ok) close(); }}>
    {f('পুরোনো PIN', a, setA, 'current-password')}{f('নতুন PIN', b, setB, 'new-password')}{f('নতুন PIN আবার', c, setC, 'new-password')}<Go busy={busy} className="btn-main w-full" disabled={[a, b, c].some((x) => x.length !== 6)}>PIN বদলান</Go></form></Sheet>;
}
