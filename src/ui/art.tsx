import * as I from 'lucide-react';
import type { Order } from '../lib/types';

/** Side view of a rickshaw, facing right */
export const Rickshaw = ({ className = '' }) => (
  <svg viewBox="0 0 84 54" className={className} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 30C6 12 16 4 32 6l4 10H22l-2 14z" fill="var(--brand)" stroke="currentColor" strokeWidth="2.5" />
    <path d="M8 30h28v7H12z" fill="var(--bad)" stroke="currentColor" strokeWidth="2.5" />
    <path d="M36 37h14l10-17 8 21M50 37l-4-14h-6M58 14h7l-5 6" stroke="currentColor" strokeWidth="2.5" />
    <circle cx="22" cy="42" r="9.5" fill="var(--card)" stroke="currentColor" strokeWidth="2.5" /><circle cx="68" cy="42" r="9.5" fill="var(--card)" stroke="currentColor" strokeWidth="2.5" />
    <circle cx="22" cy="42" r="1.5" fill="currentColor" /><circle cx="68" cy="42" r="1.5" fill="currentColor" />
  </svg>
);

const icons: Record<string, I.LucideIcon> = { store: I.Store, wheat: I.Wheat, carrot: I.Carrot, apple: I.Apple, fish: I.Fish, beef: I.Beef, milk: I.Milk, pill: I.Pill, croissant: I.Croissant, sparkles: I.Sparkles, home: I.House, pencil: I.Pencil, plug: I.Plug, package: I.Package, shirt: I.Shirt, book: I.Book, flower: I.Flower, toy: I.ToyBrick, phone: I.Smartphone, coffee: I.Coffee };
export const iconNames = Object.keys(icons);
export const CatIcon = ({ name, className = 'size-6' }: { name: string; className?: string }) => { const X = icons[name] ?? I.Package; return <X className={className} aria-hidden="true" />; };

/** The road from shop to home. The rickshaw stands where the order is. */
export function Road({ o }: { o: Order }) {
  const at = { placed: 0, accepted: 0.12, ready: 0.24, assigned: 0.36, picked: 0.68, delivered: 1 }[o.status as string] ?? 0;
  return (
    <div className="px-1" aria-hidden="true">
      <div className="relative h-16">
        <I.Store className="absolute left-0 top-3 size-8 text-brand-ink" /><I.House className="absolute right-0 top-3 size-8 text-brand-ink" />
        <div className="absolute inset-x-10 bottom-2.5 h-3 overflow-hidden rounded-full bg-muted/25">
          <div className="h-full rounded-full bg-brand-btn transition-[width] duration-700" style={{ width: `${at * 100}%` }} />
          <div className="absolute inset-x-1 top-[5px] h-[2px] bg-[repeating-linear-gradient(90deg,var(--card)_0_10px,transparent_10px_20px)]" />
        </div>
        <div className="absolute inset-x-10 top-0"><div className="absolute top-0 transition-[left] duration-700" style={{ left: `calc(${at} * (100% - 4.5rem))` }}><Rickshaw className="w-[4.5rem] text-ink" /></div></div>
      </div>
    </div>
  );
}
