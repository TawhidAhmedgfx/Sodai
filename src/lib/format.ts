import { isEn } from '../lang';
import type { OrderStatus } from './types';
export const bn = (n: number) => n.toLocaleString(isEn ? 'en-IN' : 'bn-BD');
/** Digits only, no commas: phone numbers, order numbers, codes */
export const bd = (s: string | number) => isEn ? String(s) : String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
export const en = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
export const digits = (s: string) => en(s).replace(/\D/g, '');
export const phoneOf = (s: string) => digits(s).replace(/^88(?=01)/, '').slice(0, 11);
export const tk = (n: number) => (n < 0 ? '-৳' : '৳') + bn(Math.abs(n));
export const kmText = (k: number | null) => (k == null ? '' : k < 1 ? `${bn(Math.round(k * 100) * 10)} মিটার দূরে` : `${bn(Math.round(k * 10) / 10)} কিমি দূরে`);
/** For sentences: leaves codes such as a TrxID as they are */
export const bdText = (s: string) => isEn ? s : s.replace(/[A-Za-z0-9]+/g, (w) => (/[A-Za-z]/.test(w) ? w : bd(w)));
export const clock = (t: string) => {
  const d = new Date(t), h = d.getHours();
  if (isEn) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  return `${part} ${bd(`${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`)}`;
};
export const day = (t: string) => {
  const d = new Date(t), now = new Date();
  return d.toDateString() === now.toDateString() ? `আজ ${clock(t)}` : `${d.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', { day: 'numeric', month: 'short' })}, ${clock(t)}`;
};
/** How long ago, in short words */
export const ago = (t: string) => { const m = Math.max(0, Math.floor((Date.now() - +new Date(t)) / 60000)); return m < 1 ? 'এইমাত্র' : m < 60 ? `${bn(m)} মিনিট আগে` : `${bn(Math.floor(m / 60))} ঘণ্টা আগে`; };
export const statusText: Record<OrderStatus, string> = {
  placed: 'দোকানের সাড়ার অপেক্ষা', accepted: 'প্যাকিং চলছে', ready: 'রেডি, রাইডার লাগবে', assigned: 'রাইডার দোকানে যাচ্ছে', picked: 'রাস্তায়',
  delivered: 'পৌঁছে গেছে', rejected: 'দোকান নেয়নি', expired: 'দোকান সাড়া দেয়নি', cancelled: 'বাতিল', returned: 'ফেরত গেছে',
};
export const tone = (s: OrderStatus) => s === 'delivered' ? 'bg-good-soft text-good' : ['rejected', 'expired', 'cancelled', 'returned'].includes(s) ? 'bg-bad-soft text-bad' : 'bg-brand-soft text-brand-ink';
export const roleText = { customer: 'কাস্টমার', seller: 'সেলার', rider: 'রাইডার', admin: 'অ্যাডমিন' };
export const accText = { active: 'চালু', pending: 'অনুমোদন বাকি', restricted: 'সাময়িক বন্ধ', banned: 'ব্যান' };
export const accTone = { active: 'bg-good-soft text-good', pending: 'bg-warn-soft text-ink', restricted: 'bg-bad-soft text-bad', banned: 'bg-bad-soft text-bad' };
/** Is the evening charge on now? Same rule as private.is_evening() in the database */
export const isEvening = (s: { evening_from: number; evening_to: number; evening_add: number }) => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Dhaka' }).format(new Date())), { evening_from: a, evening_to: b } = s;
  return s.evening_add > 0 && a !== b && (a > b ? h >= a || h < b : h >= a && h < b);
};
