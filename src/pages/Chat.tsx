import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Camera, Check, CheckCheck, Image as ImageI, SendHorizontal, Smile, X } from 'lucide-react';
import { MicButton } from '../ui/easy';
import { bnOf, tx } from '../lang';
import { chatPhoto, rpc, sb, sendChatPhoto } from '../lib/api';
import { useApp, useData } from '../lib/app';
import { bd, clock } from '../lib/format';
import type { ChatRole, Message, OrderFull } from '../lib/types';
import { Call, Failed, Head, Loading, Photo, Sheet, Spin, toast } from '../ui/kit';

const faces = '😀 😊 😂 😍 🙏 👍 👌 👏 🙂 😅 😢 😡 ❤️ ✅ ❌ ⏰ 🏠 🏪 🛵 📍 📞 💵 🍚 🥚 🐟 🥬 🍌 🥛 🎉 🤝 🙋 🚪'.split(' ');
const quick: Record<string, string[]> = {
  customer: ['আর কতক্ষণ লাগবে?', 'আমি বাড়িতে আছি', 'ফোন করুন'], seller: ['একটু সময় লাগবে', 'এটা নেই, অন্যটা দেব?', 'প্যাকিং শেষ'], rider: ['আমি আসছি', 'আমি দরজার সামনে', 'ঠিকানাটা আবার বলুন'],
};
/** Who is on the other end, from the order */
export function person(o: OrderFull, w: ChatRole) {
  return w === 'customer' ? { name: o.customer_name, photo: o.customer_photo, phone: o.customer_phone, sub: `কাস্টমার, ${o.area_name}` }
    : w === 'seller' ? { name: o.shop.name, photo: o.shop.photo, phone: o.shop.phone, sub: ['দোকান', o.shop.address, o.shop.area].filter(Boolean).join(', ') }
    : o.rider ? { name: o.rider.name, photo: o.rider.photo, phone: o.rider.phone, sub: `রাইডার, ${tx(o.rider.vehicle)}` } : null;
}

export function Chat() {
  const p = useParams(), id = Number(p.id), who = p.who as ChatRole, { me } = useApp(), [text, setText] = useState(''), [busy, setBusy] = useState(false), [emoji, setEmoji] = useState(false), [card, setCard] = useState(false), end = useRef<HTMLDivElement>(null);
  const o = useData(() => rpc<OrderFull>('get_order', { o: id }), [id]), d = useData(() => rpc<Message[]>('read_chat', { o: id, p_with: who }).then((m) => m.reverse()), [id, who], 8000);
  useEffect(() => {
    const ch = sb.channel('chat-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'order_id=eq.' + id }, () => d.reload()).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [id, who]); // eslint-disable-line
  const last = d.data?.at(-1)?.id; useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last]);
  if (!['customer', 'seller', 'rider'].includes(who) || who === me!.role || me!.role === 'admin') return <Navigate to={'/order/' + id} replace />;
  if (!o.data || !d.data) return <><Head title="কথা বলুন" back />{o.error || d.error ? <Failed error={o.error || d.error} retry={() => { o.reload(); d.reload(); }} /> : <Loading />}</>;
  const x = person(o.data, who); if (!x) return <Navigate to={'/order/' + id} replace />;
  const over = !!o.data.closed_at && Date.now() - +new Date(o.data.closed_at) > 86400e3;
  const send = async (body: string, image?: File) => {
    if (busy || (!body.trim() && !image)) return; setBusy(true);
    try { const path = image ? await sendChatPhoto(image, id, me!.id) : null; await rpc('send_message', { o: id, p_with: who, p_body: bnOf(body), p_image: path }); if (body === text) setText(''); setEmoji(false); d.reload(); }
    catch (e) { toast((e as Error).message, '', undefined, true); } finally { setBusy(false); }
  };
  const pick = (label: string, icon: React.ReactNode, cam: boolean) => <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-brand-ink">{icon}<input type="file" accept="image/*" {...(cam ? { capture: 'environment' as const } : {})} aria-label={label} className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send('', f); }} /></label>;
  return <div className="pb-24"><Head title={x.name} back><button aria-label={x.name + ' এর তথ্য'} onClick={() => setCard(true)}><Photo round src={x.photo} alt={x.name} className="size-11" /></button></Head>
    {!d.data.length && <p className="py-10 text-center text-muted">{x.name} কে লিখুন, বা ছবি পাঠান।</p>}
    <ol className="space-y-2">{d.data.map((m) => { const mine = m.from_id === me!.id; return <li key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}><div className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${mine ? 'rounded-br-md bg-brand-btn text-white' : 'rounded-bl-md border border-line bg-card'}`}>
      {m.image && <Pic path={m.image} />}{m.body && <p className="whitespace-pre-wrap break-words text-[1.05rem]">{tx(m.body)}</p>}
      <span className={`flex items-center justify-end gap-1 text-xs ${mine ? 'text-white/85' : 'text-muted'}`}>{clock(m.created_at)}{mine && (m.read_at ? <b className="flex items-center gap-0.5" aria-label="দেখেছে"><CheckCheck className="size-4" />দেখেছে</b> : m.got_at ? <CheckCheck className="size-4" aria-label="পৌঁছেছে" /> : <Check className="size-4" aria-label="পাঠানো হয়েছে" />)}</span></div></li>; })}</ol><div ref={end} className="h-2" />
    <div data-nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card safe-b"><div className="mx-auto max-w-xl px-2 py-2">{over ? <p className="py-2 text-center text-muted">অর্ডার শেষ হয়ে গেছে, আর লেখা যাবে না।</p> : <>
      {!text && !emoji && <div className="no-bar mb-2 flex gap-2 overflow-x-auto px-1">{quick[me!.role].map((q) => <button key={q} disabled={busy} className="chip min-h-9 shrink-0 border border-line" onClick={() => send(q)}>{q}</button>)}</div>}
      {emoji && <div className="mb-2 grid max-h-40 grid-cols-8 overflow-y-auto">{faces.map((f) => <button key={f} className="grid h-11 place-items-center text-2xl" onClick={() => setText(text + f)}>{f}</button>)}</div>}
      <form className="flex items-end gap-0.5" onSubmit={(e) => { e.preventDefault(); send(text); }}><button type="button" aria-label="ইমোজি" aria-expanded={emoji} className="grid size-11 shrink-0 place-items-center rounded-full text-brand-ink" onClick={() => setEmoji(!emoji)}>{emoji ? <X /> : <Smile />}</button>{pick('ক্যামেরা', <Camera />, true)}{pick('গ্যালারি থেকে ছবি', <ImageI />, false)}
        <textarea aria-label="মেসেজ" rows={1} maxLength={1000} className="input max-h-28 min-h-11 flex-1 resize-none [field-sizing:content]" placeholder="লিখুন..." value={text} onChange={(e) => setText(e.target.value)} />{!text && <MicButton prompt="কী লিখবেন বলুন" onText={setText} />}
        <button aria-label="পাঠান" disabled={busy || !text.trim()} className="ml-1 grid size-11 shrink-0 place-items-center rounded-full bg-brand-btn text-white disabled:opacity-50">{busy ? <Spin className="size-5" /> : <SendHorizontal className="size-5" />}</button></form></>}</div></div>
    {card && <Sheet title={x.name} onClose={() => setCard(false)}><div className="flex items-center gap-4"><Photo round src={x.photo} alt={x.name} className="size-24 shrink-0 text-3xl" /><div className="min-w-0 flex-1"><p className="text-muted">{x.sub}</p><b className="text-lg">{bd(x.phone)}</b></div><Call phone={x.phone} label={x.name + ' কে ফোন করুন'} /></div></Sheet>}
  </div>;
}
function Pic({ path }: { path: string }) {
  const d = useData(() => chatPhoto(path), [path]), [big, setBig] = useState(false);
  if (!d.data) return <span className="grid h-40 w-48 place-items-center rounded-xl bg-black/10">{d.error ? 'ছবি আসেনি' : <Spin />}</span>;
  return <><button onClick={() => setBig(true)}><img src={d.data} alt="পাঠানো ছবি" className="mb-1 max-h-60 rounded-xl object-cover" /></button>{big && <Sheet title="ছবি" onClose={() => setBig(false)}><img src={d.data} alt="পাঠানো ছবি" className="max-h-[70dvh] w-full object-contain text-ink" /></Sheet>}</>;
}
