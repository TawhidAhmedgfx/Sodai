import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useApp } from '../lib/app';
import { hush, say } from '../lib/voice';
import type { Role } from '../lib/types';

/** One thing to tap. The real button carries data-guide="<id>". Shown when that button is on screen, once. */
const steps: Partial<Record<Role, [string, string][]>> = {
  customer: [
    ['take', 'পণ্য কিনতে এখানে চাপুন। পণ্যটা ঝুড়িতে যাবে।'], ['basket', 'এবার এখানে চেপে ঝুড়ি খুলুন।'], ['pin', 'ম্যাপে বাড়ির জায়গা দেখিয়ে দিন, রাইডার সহজে খুঁজে পাবে।'], ['order', 'সব ঠিক থাকলে এখানে চেপে অর্ডার করুন।'],
    ['fare-yes', 'দোকান নতুন ভাড়া চেয়েছে। রাজি থাকলে এখানে চাপুন।'], ['pay', 'আগে টাকা দিতে চাইলে এখানে চাপুন। না দিলে হাতে পেয়ে নগদ দেবেন।'], ['code', 'জিনিস বুঝে পাওয়ার পর রাইডারকে এই কোড বলুন। আগে বলবেন না।'],
  ],
  seller: [
    ['open', 'দোকান খুলতে এই সুইচ চাপুন। খোলা থাকলেই অর্ডার আসবে।'], ['products', 'পণ্য তুলতে এখানে চাপুন।'], ['new-product', 'এখানে চেপে নতুন পণ্যের ছবি আর দাম দিন।'],
    ['new-order', 'নতুন অর্ডার এসেছে। এখানে চেপে দেখুন।'], ['accept', 'অর্ডার নিতে এখানে চাপুন।'], ['pay-ok', 'নিজের অ্যাপে টাকা মিলিয়ে দেখুন। তারপর এখানে চাপুন।'], ['ready', 'প্যাকিং শেষ হলে এখানে চাপুন।'], ['call', 'রাইডার লাগলে এখানে চেপে ডাক দিন।'], ['given', 'রাইডারের হাতে পণ্য দেওয়ার পর এখানে চাপুন।'],
  ],
  rider: [
    ['online', 'কাজ পেতে এই সুইচ চেপে অনলাইন হন।'], ['queue', 'কোন কোন অর্ডার রাইডার খুঁজছে, এখানে চেপে দেখুন।'], ['go', 'কাজটা নিতে এখানে চাপুন।'], ['job', 'হাতের কাজ দেখতে এখানে চাপুন।'], ['arrived', 'দোকানে পৌঁছে এখানে চাপুন।'],
    ['customer-code', 'কাস্টমারের কাছ থেকে চার সংখ্যার কোড নিয়ে এখানে লিখুন।'], ['done', 'টাকা আর কোড মিলে গেলে এখানে চাপুন।'],
  ],
};
const KEY = 'sodai-guide';
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
export const restartGuide = () => localStorage.removeItem(KEY);

export function Guide() {
  const { me, prefs, setPrefs } = useApp(), [at, setAt] = useState<{ id: string; text: string; r: DOMRect } | null>(null), done = useRef(read()), said = useRef('');
  const list = me && steps[me.role], on = prefs.guide && !!list && me?.status === 'active', voice = useRef(false); voice.current = prefs.voice ?? me?.role !== 'customer';
  useEffect(() => {
    if (!on) { setAt(null); return; }
    done.current = read();
    const finish = (id: string) => { if (done.current.includes(id)) return; done.current = [...done.current, id]; localStorage.setItem(KEY, JSON.stringify(done.current)); };
    const look = () => {
      const box = document.querySelector('[role=dialog]'); // an open sheet comes first
      for (const [id, text] of list!) {
        if (done.current.includes(id)) continue;
        const e = [...(box ?? document).querySelectorAll<HTMLElement>(`[data-guide="${id}"]`)].find((x) => x.offsetParent !== null && !(x as HTMLButtonElement).disabled); if (!e) continue;
        const r = e.getBoundingClientRect(); if (r.width < 4) continue;
        if (said.current !== id) {
          said.current = id; if (r.top < 60 || r.bottom > innerHeight - 90) e.scrollIntoView({ block: 'center' });
          if (voice.current) say(text);
        }
        setAt((o) => (o && o.id === id && Math.abs(o.r.top - r.top) < 1 && Math.abs(o.r.left - r.left) < 1 ? o : { id, text, r })); return;
      }
      setAt(null);
    };
    // The step is done when its own button is used
    const tap = (e: Event) => { const id = (e.target as HTMLElement).closest?.<HTMLElement>('[data-guide]')?.dataset.guide; if (id) { finish(id); hush(); setTimeout(look, 60); } };
    look(); const t = setInterval(look, 350); addEventListener('click', tap, true); addEventListener('focusin', tap, true); addEventListener('scroll', look, { passive: true });
    return () => { clearInterval(t); removeEventListener('click', tap, true); removeEventListener('focusin', tap, true); removeEventListener('scroll', look); };
  }, [on, list]);
  if (!on || !at) return null;
  const { r } = at, below = r.top < innerHeight * 0.45, mid = Math.min(innerWidth - 28, Math.max(28, r.left + r.width / 2)), Arrow = below ? ArrowUp : ArrowDown;
  return <div className="pointer-events-none fixed inset-0 z-[55]">
    <div className="guide-ring absolute rounded-2xl" style={{ left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12 }} />
    <Arrow className={`absolute size-10 text-brand-ink ${below ? 'guide-up' : 'guide-down'}`} strokeWidth={3} style={{ left: mid - 20, top: below ? r.bottom + 10 : r.top - 52 }} />
    <div role="status" className="absolute inset-x-4 mx-auto max-w-sm rounded-2xl bg-[#1e293b] p-4 text-white shadow-lg dark:bg-white dark:text-[#1e293b]" style={below ? { top: r.bottom + 56 } : { bottom: innerHeight - r.top + 58 }}>
      <p className="text-lg font-medium">{at.text}</p>
      <div className="pointer-events-auto mt-2 flex justify-between"><button className="min-h-11 font-semibold underline underline-offset-4" onClick={() => { hush(); setPrefs({ guide: false }); }}>গাইড বন্ধ করুন</button>
        <button className="min-h-11 px-2 font-semibold underline underline-offset-4" onClick={() => { done.current = [...done.current, at.id]; localStorage.setItem(KEY, JSON.stringify(done.current)); hush(); setAt(null); }}>পরেরটা</button></div></div></div>;
}
