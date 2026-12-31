import { tx } from '../lang';
import { useState } from 'react';
import { BadgeCheck, Banknote, Copy, QrCode, Smartphone } from 'lucide-react';
import { rows, rpc, sb, say } from '../lib/api';
import { useAct, useApp, useData } from '../lib/app';
import { bd, phoneOf, tk } from '../lib/format';
import type { OrderFull, PayKind, PayWay } from '../lib/types';
import { askReason, confirm, Field, Go, Loading, Photo, PickPhoto, Sheet, Switch, toast } from './kit';

export const payName: Record<PayKind, string> = { bkash: 'বিকাশ', nagad: 'নগদ (Nagad)', rocket: 'রকেট', qr: 'বাংলা QR' };
const kinds = Object.keys(payName) as PayKind[];
export const total = (o: OrderFull) => o.items_total + o.fare;

/** The shop's numbers and QR, as the customer (or the rider at the door) needs them */
function Way({ w, amount }: { w: PayWay; amount: number }) {
  const [big, setBig] = useState(false);
  return <div className="space-y-3 rounded-xl border border-line p-4">
    {w.phone && <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><span className="text-muted">{payName[w.kind]} নম্বর, Send Money</span><b className="block text-2xl tracking-wide">{bd(w.phone)}</b></div><button type="button" className="btn btn-line btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(w.phone!); toast('নম্বর কপি হয়েছে'); } catch { toast('কপি হয়নি, নম্বরটা লিখে নিন', '', undefined, true); } }}><Copy className="size-4" />কপি</button></div>}
    {w.qr && <button type="button" onClick={() => setBig(true)} className="flex w-full items-center gap-3 text-left font-semibold text-brand-ink"><Photo src={w.qr} alt="QR" className="size-16" />QR বড় করে দেখুন</button>}
    {big && <Sheet title={`${payName[w.kind]}, ${tk(amount)}`} onClose={() => setBig(false)}><img src={w.qr!} alt={`${payName[w.kind]} QR`} className="mx-auto max-h-[65dvh] w-full rounded-xl bg-white object-contain p-2" /></Sheet>}
  </div>;
}

/** One badge that everybody reads the same way */
export function PaidBadge({ o }: { o: OrderFull }) {
  if (o.paid_at) return <p className="flex items-center justify-center gap-2 rounded-2xl bg-good px-4 py-3 text-xl font-bold text-white dark:text-[#0f1214]"><BadgeCheck />টাকা দেওয়া হয়ে গেছে</p>;
  return <div className="rounded-2xl border-2 border-dashed border-warn bg-warn-soft px-4 py-3 text-center text-warn"><span className="font-semibold">নগদ নিতে হবে</span><b className="block text-4xl">{tk(total(o))}</b></div>;
}

/** Customer: pay the shop now, or cash at the door */
export function PayCustomer({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), [open, setOpen] = useState(false), [kind, setKind] = useState<PayKind | null>(null), [from, setFrom] = useState(''), [trx, setTrx] = useState('');
  const p = o.payment, w = o.pay.find((x) => x.kind === kind) ?? o.pay[0];
  if (o.refund_due) return <p className={`rounded-xl px-4 py-3 font-medium ${o.refunded_at ? 'bg-good-soft text-good' : 'bg-warn-soft'}`}>{o.refunded_at ? `দোকান ${tk(total(o))} ফেরত দিয়েছে।` : `দোকান আপনাকে ${tk(total(o))} ফেরত দেবে। দেরি হলে দোকানে ফোন করুন।`}</p>;
  if (o.closed_at || !o.accepted_at) return null;
  if (p?.status === 'approved') return <p className="flex items-center gap-2 rounded-xl bg-good-soft px-4 py-3 font-semibold text-good"><BadgeCheck />{tk(p.amount!)} দেওয়া হয়ে গেছে। রাইডারকে টাকা দিতে হবে না।</p>;
  if (p?.status === 'pending') return <p className="rounded-xl bg-warn-soft px-4 py-3"><b>দোকান টাকা মিলিয়ে দেখছে</b><span className="block">{payName[p.method!]}, TrxID {p.trx_id}</span></p>;
  if (o.fare_by) return <button disabled className="btn btn-line w-full">ভাড়া ঠিক হলে টাকা দিতে পারবেন</button>;
  if (!o.pay.length) return null;
  return <div className="card p-4">{p?.status === 'rejected' && <p className="mb-3 rounded-xl bg-bad-soft px-4 py-3 text-bad"><b>টাকা মেলেনি।</b> {tx(p.reason ?? '')}</p>}
    <div className="flex items-center gap-3"><Banknote className="size-7 shrink-0 text-good" /><p className="flex-1"><b className="block">হাতে পেয়ে নগদ {tk(total(o))}</b><span className="text-muted">কিছু করতে হবে না</span></p></div>
    <button data-guide="pay" className="btn btn-line mt-3 w-full" onClick={() => setOpen(true)}><Smartphone className="size-5" />এখনই অনলাইনে দিন</button>
    {open && <Sheet title={`${tk(total(o))} দিন`} onClose={() => setOpen(false)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await act(async () => { if (!(await rpc<boolean>('submit_payment', { o: o.id, p_method: w.kind, p_sender: from, p_trx: trx }))) throw new Error('এই TrxID আগে ব্যবহার হয়েছে। মিলিয়ে আবার লিখুন'); return true; }, 'দোকানকে জানানো হয়েছে'); if (ok) setOpen(false); }}>
      {o.pay.length > 1 && <div className="flex flex-wrap gap-2">{o.pay.map((x) => <button type="button" key={x.kind} aria-pressed={x === w} className={`btn btn-sm ${x === w ? 'btn-on' : 'btn-line'}`} onClick={() => setKind(x.kind)}>{payName[x.kind]}</button>)}</div>}
      <p><b>১.</b> নিজের অ্যাপ থেকে দোকানকে <b>{tk(total(o))}</b> পাঠান।</p><Way w={w} amount={total(o)} />
      <p><b>২.</b> পাঠানোর পর মেসেজে পাওয়া তথ্য লিখুন।</p>
      <Field label="যে নম্বর থেকে পাঠিয়েছেন"><input className="input" inputMode="numeric" value={from} onChange={(e) => setFrom(phoneOf(e.target.value))} placeholder="01XXXXXXXXX" /></Field>
      <Field label="TrxID"><input className="input uppercase" value={trx} maxLength={24} autoComplete="off" autoCapitalize="characters" onChange={(e) => setTrx(e.target.value)} /></Field>
      <Go busy={busy} className="btn-main w-full" disabled={from.length !== 11 || trx.trim().length < 6}>টাকা পাঠিয়েছি</Go><p className="text-muted">দোকান নিজের অ্যাপে মিলিয়ে দেখলে অর্ডারে "টাকা দেওয়া হয়ে গেছে" দেখাবে।</p></form></Sheet>}
  </div>;
}

/** Shop: check a payment, give money back */
export function PaySeller({ o }: { o: OrderFull }) {
  const { act, busy } = useAct(), p = o.payment;
  if (o.refund_due && !o.refunded_at) return <div className="space-y-3 rounded-2xl bg-bad-soft p-4"><p><b className="text-bad">কাস্টমারকে {tk(total(o))} ফেরত দিন</b><span className="block">{payName[p!.method!]} থেকে এসেছিল: {bd(p!.sender!)}</span></p><Go busy={busy} className="btn-main w-full" onClick={async () => { if (await confirm(`${tk(total(o))} ফেরত দিয়েছেন?`, 'কাস্টমার এটা দেখতে পাবে।', 'দিয়েছি')) act(() => rpc('mark_refunded', { o: o.id }), 'কাস্টমারকে জানানো হয়েছে'); }}>ফেরত দিয়েছি</Go></div>;
  if (p?.status !== 'pending') return null;
  const decide = (ok: boolean, why?: string) => act(() => rpc('decide_payment', { p_id: p.id, p_ok: ok, p_reason: why ?? null }), ok ? 'টাকা বুঝে পেয়েছেন' : 'কাস্টমারকে জানানো হয়েছে');
  return <section aria-label="টাকা মেলান" className="space-y-3 rounded-2xl bg-warn-soft p-4"><h2 className="text-lg">{tk(p.amount!)} এসেছে কিনা দেখুন</h2>
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-card p-3"><dt className="text-muted">কোথায়</dt><dd className="font-semibold">{payName[p.method!]}</dd><dt className="text-muted">কোন নম্বর থেকে</dt><dd className="font-semibold">{bd(p.sender!)}</dd><dt className="text-muted">TrxID</dt><dd className="select-all text-lg font-bold">{p.trx_id}</dd></dl>
    <p className="text-muted">নিজের {payName[p.method!]} অ্যাপে মিলিয়ে দেখুন, তারপর চাপুন।</p>
    <div className="grid grid-cols-[1fr_2fr] gap-3"><Go busy={busy} className="btn-bad" onClick={async () => { const w = await askReason('টাকা মেলেনি?', ['এই TrxID এ টাকা আসেনি', 'টাকা কম এসেছে'], 'জানিয়ে দিন', 'কাস্টমার কারণটা দেখতে পাবে।'); if (w) decide(false, w); }}>মেলেনি</Go><Go data-guide="pay-ok" busy={busy} onClick={async () => { if (await confirm(`${tk(p.amount!)} পেয়েছেন?`, 'এরপর রাইডার আর টাকা নেবে না।', 'পেয়েছি')) decide(true); }}>টাকা পেয়েছি</Go></div></section>;
}

/** Rider at the door: the shop's QR and numbers, for a customer without cash */
export function ShowQr({ o }: { o: OrderFull }) {
  const [open, setOpen] = useState(false);
  if (o.paid_at || !o.pay.length) return null;
  return <><button type="button" className="btn btn-line w-full" onClick={() => setOpen(true)}><QrCode className="size-5" />দোকানের QR দেখান</button>
    {open && <Sheet title={`দোকানকে ${tk(total(o))} দিন`} onClose={() => setOpen(false)}><div className="space-y-3">{o.pay.map((w) => <Way key={w.kind} w={w} amount={total(o)} />)}<p className="text-muted">কাস্টমার টাকা পাঠিয়ে নিজের অ্যাপে TrxID দিলে দোকান মিলিয়ে দেখবে।</p></div></Sheet>}</>;
}

/** Shop settings: where customers may send money */
export function PaySetup({ close }: { close: () => void }) {
  const { me } = useApp(), d = useData(() => rows<PayWay[]>(sb.from('shop_pay').select().eq('shop_id', me!.id)), []), [edit, setEdit] = useState<PayKind | null>(null);
  return <Sheet title="টাকা নেওয়ার নম্বর ও QR" onClose={close}><p className="mb-4 text-muted">এখানে দিলে কাস্টমার আগেই টাকা পাঠাতে পারবে। টাকা সরাসরি আপনার কাছে যায়, Sodai এর কাছে না।</p>
    {!d.data ? <Loading /> : <div className="divide-y divide-line rounded-xl border border-line">{kinds.map((k) => { const w = d.data!.find((x) => x.kind === k); return <button key={k} className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setEdit(k)}><span className="flex-1"><b className="block">{payName[k]}</b><span className="text-muted">{w ? [w.phone && bd(w.phone), w.qr && 'QR আছে', !w.active && 'বন্ধ'].filter(Boolean).join(', ') : 'দেওয়া হয়নি'}</span></span><span className="font-semibold text-brand-ink">{w ? 'বদলান' : 'যোগ করুন'}</span></button>; })}</div>}
    {edit && <EditWay k={edit} w={d.data!.find((x) => x.kind === edit)} close={() => { setEdit(null); d.reload(); }} />}</Sheet>;
}
function EditWay({ k, w, close }: { k: PayKind; w?: PayWay; close: () => void }) {
  const { me } = useApp(), { act, busy } = useAct(), [phone, setPhone] = useState(w?.phone ?? ''), [qr, setQr] = useState(w?.qr ?? null), [on, setOn] = useState(w?.active ?? true);
  const run = async (f: () => PromiseLike<{ error: { code?: string; message: string } | null }>, done: string) => { const ok = await act(async () => { const { error } = await f(); if (error) throw new Error(say(error)); return true; }, done); if (ok) close(); };
  return <Sheet title={payName[k]} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (phone && !/^01[3-9]\d{8}$/.test(phone)) return toast('নম্বর ঠিক নেই', '', undefined, true); run(() => sb.from('shop_pay').upsert({ shop_id: me!.id, kind: k, phone: phone || null, qr, active: on }), 'সেভ হয়েছে'); }}>
    <Field label={k === 'qr' ? 'নম্বর (না থাকলে খালি)' : `${payName[k]} নম্বর`}><input className="input" inputMode="numeric" value={phone} onChange={(e) => setPhone(phoneOf(e.target.value))} placeholder="01XXXXXXXXX" /></Field>
    <div><span className="mb-2 block font-semibold">QR কোডের ছবি (না থাকলে বাদ দিন)</span><PickPhoto uid={me!.id} src={qr} label={`${payName[k]} QR`} onDone={setQr} /></div>
    <div className="flex items-center justify-between"><span className="font-semibold">কাস্টমারকে দেখান</span><Switch label="কাস্টমারকে দেখান" on={on} set={setOn} /></div>
    <Go busy={busy} className="btn-main w-full" disabled={!phone && !qr}>সেভ করুন</Go>
    {w && <button type="button" className="w-full py-2 font-semibold text-bad" onClick={async () => { if (await confirm(`${payName[k]} বাদ দেবেন?`, '', 'বাদ দিন', true)) run(() => sb.from('shop_pay').delete().eq('shop_id', me!.id).eq('kind', k), 'বাদ দেওয়া হয়েছে'); }}>বাদ দিন</button>}</form></Sheet>;
}
