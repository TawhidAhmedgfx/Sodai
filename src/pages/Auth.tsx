import { RICKSHAW, VEHICLES } from '../lib/stored';
import { tx } from '../lang';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bike, ChevronRight, ShoppingBasket, Store } from 'lucide-react';
import { account, useSession_ } from '../lib/api';
import { useAct, useApp } from '../lib/app';
import { bd, digits, phoneOf } from '../lib/format';
import { deviceId, paintBars, type Pos } from '../lib/native';
import { Field, Go, Head, toast } from '../ui/kit';
import { Rickshaw } from '../ui/art';
import { LangChip } from '../ui/easy';
import { Bag } from '../ui/brand';
import { useRelease } from '../ui/update';
import { isAdminApp, isWeb } from '../lib/what';
import { PinField, PlaceField } from '../ui/place';

type Out = { session: { access_token: string; refresh_token: string } };
const Num = ({ value, set, max, ...p }: { value: string; set: (v: string) => void; max: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'max'>) =>
  <input {...p} className="input" inputMode="numeric" value={value} onChange={(e) => set(max === 11 ? phoneOf(e.target.value) : digits(e.target.value).slice(0, max))} />;

export function Login() {
  const go = useNavigate(), { busy, act } = useAct(), { settings } = useApp();
  const [phone, setPhone] = useState(''), [pin, setPin] = useState('');
  return (
    <div className="mx-auto min-h-dvh max-w-md">
      <div data-bar className="flow-root bg-brand px-6 pb-12 text-center text-white safe-t"><div className="-mr-3 pt-2 text-right"><LangChip className="bg-white/20" /></div><Bag className="mx-auto mb-3 mt-2 w-20" /><h1 className="text-3xl">Sodai</h1><p className="mt-1 text-xl font-bold">এলাকার বাজার, ঘরের দরজায়</p></div>
      <form className="relative -mt-6 space-y-4 rounded-t-[1.75rem] bg-bg px-6 pt-8" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await account<Out>({ action: 'login', phone, pin }); await useSession_(r.session); go('/', { replace: true }); }); }}>
        <Field label="মোবাইল নম্বর"><Num value={phone} set={setPhone} max={11} autoComplete="tel" placeholder="01XXXXXXXXX" /></Field>
        <Field label="৬ সংখ্যার PIN"><Num value={pin} set={setPin} max={6} type="password" autoComplete="current-password" /></Field>
        <Go busy={busy} className="btn-main w-full" disabled={phone.length !== 11 || pin.length !== 6}>লগইন করুন</Go>
        <Link to={isWeb ? '/join/customer' : '/join'} className="btn btn-line w-full">নতুন অ্যাকাউন্ট খুলুন</Link>
        <Link to="/" className="block py-2 text-center font-semibold text-brand-ink">আগে বাজার ঘুরে দেখি</Link>
        <p className="text-center text-muted">PIN ভুলে গেলে অ্যাডমিনকে ফোন করুন{settings.support_phone && <>: <a className="font-semibold text-brand-ink" href={'tel:' + settings.support_phone}>{bd(settings.support_phone)}</a></>}</p>
      </form>
    </div>
  );
}

export function AdminLogin() {
  const { busy, act } = useAct(), [phone, setPhone] = useState(''), [pin, setPin] = useState('');
  return <div data-bar className="grid min-h-dvh place-items-center bg-bg p-4"><form className="card w-full max-w-sm space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await account<Out>({ action: 'login', phone, pin }); await useSession_(r.session); }); }}>
    <div className="text-center"><span className="mx-auto mb-3 grid size-20 place-items-center rounded-3xl bg-brand"><Bag className="w-12" /></span><h1 className="text-2xl">Sodai অ্যাডমিন</h1></div>
    <Field label="মোবাইল নম্বর"><Num value={phone} set={setPhone} max={11} autoComplete="tel" placeholder="01XXXXXXXXX" /></Field><Field label="৬ সংখ্যার PIN"><Num value={pin} set={setPin} max={6} type="password" autoComplete="current-password" /></Field>
    <Go busy={busy} className="btn-main w-full" disabled={phone.length !== 11 || pin.length !== 6}>লগইন করুন</Go><Link to="/join/admin" className="block text-center text-muted">সেটআপ কোড আছে</Link><div className="text-center"><LangChip className="text-brand-ink" /></div></form></div>;
}
/** Every kind of account has its own place. The database checks the role too, this only shows the way. */
export function WrongApp() {
  const { me, logout } = useApp(), { act, busy } = useAct(), app = useRelease('main');
  const text = me!.role === 'admin' ? ['এটা অ্যাডমিনের অ্যাকাউন্ট', 'Sodai Admin অ্যাপ বা কম্পিউটারের অ্যাডমিন প্রোগ্রামে লগইন করুন।'] : isAdminApp ? ['এটা অ্যাডমিনের অ্যাকাউন্ট না', 'কেনাকাটা, দোকান বা রাইডারের কাজের জন্য Sodai অ্যাপ খুলুন।'] : ['দোকান ও রাইডারের কাজ অ্যাপে', 'ওয়েবসাইট শুধু কেনাকাটার জন্য। কাজের জন্য Sodai অ্যাপ লাগবে।'];
  return <div data-bar className="grid min-h-dvh place-items-center bg-bg p-6 text-center"><div className="max-w-sm"><h1 className="text-2xl">{text[0]}</h1><p className="mb-6 mt-2 text-muted">{text[1]}</p>{isWeb && app && <a href={app.url} className="btn btn-main mb-3 w-full">অ্যাপ নামান</a>}<Go busy={busy} className="btn-line w-full" onClick={() => act(logout)}>লগআউট</Go></div></div>;
}

const kinds = [
  ['customer', 'আমি কিনতে চাই', 'ঘরে বসে বাজার আনাব', ShoppingBasket], ['seller', 'আমার দোকান আছে', 'পণ্য তুলব, অর্ডার নেব', Store], ['rider', 'আমি রিকশা চালাই', 'বাজার পৌঁছে ভাড়া নেব', Bike],
] as const;

export function Join({ only }: { only?: string }) {
  const p = useParams();
  const role = only ?? (isWeb ? 'customer' : p.role), go = useNavigate();
  if (role && ['customer', 'seller', 'rider', ...(isAdminApp ? ['admin'] : [])].includes(role)) return <JoinForm key={role} role={role} />;
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-8"><Head title="নতুন অ্যাকাউন্ট" back />
      <Rickshaw className="mx-auto mb-5 w-44 text-ink" />
      <div className="card divide-y divide-line">{kinds.map(([r, t, d, Icon]) => <button key={r} onClick={() => go('/join/' + r)} className="flex w-full items-center gap-4 p-4 text-left">
        <span data-role={r} className="grid size-12 place-items-center rounded-full bg-[var(--brand)] text-white"><Icon /></span><span className="flex-1"><b className="block text-lg">{t}</b><span className="text-muted">{d}</span></span><ChevronRight className="text-muted" /></button>)}</div>
      <Link to="/login" className="mt-5 block py-2 text-center font-semibold text-brand-ink">অ্যাকাউন্ট আছে, লগইন করব</Link>
    </div>
  );
}

function JoinForm({ role }: { role: string }) {
  const { cats, me, setPrefs } = useApp(), go = useNavigate(), { busy, act } = useAct();
  // The form already wears the colour of the role that is being chosen
  useEffect(() => { document.documentElement.dataset.role = role; paintBars(); return () => { document.documentElement.dataset.role = me?.role ?? (isAdminApp ? 'admin' : 'customer'); }; }, [role, me?.role]);
  const [f, setF] = useState<Record<string, string>>({ vehicle: RICKSHAW }), [far, setFar] = useState<number[]>([]), [pos, setPos] = useState<Pos | null>(null), [more, setMore] = useState(false);
  const set = (k: string) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const text = (k: string, label: string, hint?: string, max = 80) => <Field label={label} hint={hint}><input className="input" value={f[k] ?? ''} onChange={(e) => set(k)(e.target.value)} maxLength={max} autoComplete={k === 'name' ? 'name' : 'off'} /></Field>;
  const num = (k: string, label: string, max: number, hint?: string, pw?: boolean) => <Field label={label} hint={hint}><Num value={f[k] ?? ''} set={set(k)} max={max} type={pw ? 'password' : 'text'} autoComplete={pw ? 'new-password' : 'off'} /></Field>;
  const area = <PlaceField label={role === 'rider' ? 'আপনার বাড়ি কোথায়' : role === 'seller' ? 'দোকান কোন বাজারে বা এলাকায়' : 'আপনার গ্রাম বা এলাকা'} value={f.area_id ? [Number(f.area_id)] : []} set={([a]) => set('area_id')(String(a))} />;
  const submit = () => act(async () => {
    if (f.pin !== f.pin2) throw new Error('দুই ঘরে PIN এক হয়নি');
    const { pin, pin2: _, ...rest } = f;
    const r = await account<Out>({ action: 'register', pin, form: { ...rest, role, areas: far, device: await deviceId(), ...(pos ?? {}) } });
    await useSession_(r.session); if (role !== 'admin') setPrefs({ guide: true }); go('/', { replace: true });
    toast(role === 'customer' || role === 'admin' ? 'অ্যাকাউন্ট খোলা হয়েছে' : 'আবেদন জমা হয়েছে', role === 'customer' || role === 'admin' ? '' : 'অ্যাডমিন দেখে অনুমোদন দেবে');
  });
  const title = { customer: 'কাস্টমার অ্যাকাউন্ট', seller: 'দোকান খুলুন', rider: 'রাইডার অ্যাকাউন্ট', admin: 'অ্যাডমিন সেটআপ' }[role]!;
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-10"><Head title={title} back />
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {role === 'admin' && text('admin_code', 'সেটআপ কোড', 'একবারই কাজ করে')}
        {role === 'seller' && <>{text('shop_name', 'দোকানের নাম')}
          <Field label="কী ধরনের দোকান"><select className="input" value={f.category_id ?? ''} onChange={(e) => set('category_id')(e.target.value)}><option value="">বাছুন</option>{cats.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></>}
        {text('name', 'আপনার নাম', role === 'seller' || role === 'rider' ? 'NID তে যেমন আছে' : undefined)}
        {num('phone', 'মোবাইল নম্বর', 11, 'যে নম্বর সব সময় চালু থাকে')}
        {role !== 'admin' && <>{area}{role !== 'rider' && text('address', role === 'seller' ? 'দোকানের ঠিকানা' : 'পুরো ঠিকানা', role === 'seller' ? undefined : 'পাড়া, রাস্তা, চেনার মতো কিছু', 300)}</>}
        {role === 'rider' && <>
          <PlaceField many only="bazar" label="কোন কোন বাজারে কাজ করবেন" value={far} set={setFar} hint="এই বাজারের দোকান থেকে ডাক আসবে" />
          <Field label="কী চালান"><select className="input" value={f.vehicle} onChange={(e) => set('vehicle')(e.target.value)}>{VEHICLES.map((v) => <option key={v} value={v}>{tx(v)}</option>)}</select></Field></>}
        {(role === 'seller' || role === 'rider') && <>{num('nid', 'NID নম্বর', 17, 'শুধু অ্যাডমিন দেখতে পাবে')}{num('bkash', 'বিকাশ নম্বর (না থাকলে খালি রাখুন)', 11)}</>}
        {(role === 'seller' || role === 'customer') && <PinField label={role === 'seller' ? 'দোকানের জায়গা' : 'বাড়ির জায়গা'} value={pos} set={setPos} near={Number(f.area_id) || null} hint={role === 'seller' ? 'দোকানে বসে "এখানে আছি" চাপুন' : 'না দিলেও চলবে, দিলে রাইডার সহজে খুঁজে পাবে'} />}
        {role === 'customer' && (more ? <div className="space-y-4">{num('phone2', 'আরেকটি নম্বর', 11)}{text('holding', 'হোল্ডিং নম্বর', undefined, 40)}{text('father_name', 'বাবার নাম')}{text('local_name', 'এলাকায় যে নামে চেনে')}</div>
          : <button type="button" className="font-semibold text-brand-ink" onClick={() => setMore(true)}>আরও তথ্য দিন, বাড়ি খুঁজতে সুবিধা হবে</button>)}
        {num('pin', '৬ সংখ্যার PIN বানান', 6, 'কাউকে বলবেন না। অ্যাডমিনও চাইবে না', true)}{num('pin2', 'PIN আবার লিখুন', 6, undefined, true)}
        <Go busy={busy} className="btn-main w-full" disabled={!f.name || f.phone?.length !== 11 || f.pin?.length !== 6 || f.pin2?.length !== 6}>{role === 'seller' || role === 'rider' ? 'আবেদন জমা দিন' : 'অ্যাকাউন্ট খুলুন'}</Go>
      </form>
    </div>
  );
}
