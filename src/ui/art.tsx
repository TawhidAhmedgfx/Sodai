import { useEffect, useRef } from 'react';
import L from 'leaflet';
import * as I from 'lucide-react';
import type { Route } from '../lib/route';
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

export interface Pin { id: string; lat: number; lng: number; kind: 'shop' | 'home' | 'rider'; label: string; dim?: boolean }
const pinSvg = {
  shop: '<path d="M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6"/>', home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', rider: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l3-9h5l4 9M9 8H6"/>',
};
const colour = { shop: '#2563eb', home: '#047857', rider: '#c2410c' }; // same as the role colours
/** Leaflet map with OpenStreetMap pictures. A guessed road is drawn dashed. */
export function MapView({ pins, road, className = 'h-64', onPick }: { onPick?: (id: string) => void; pins: Pin[]; road?: Route | null; className?: string }) {
  const line = useRef<L.LayerGroup>(null), picked = useRef(onPick); picked.current = onPick;
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), marks = useRef(new Map<string, L.Marker>()), fitted = useRef('');
  useEffect(() => {
    const m = L.map(box.current!, { attributionControl: true, zoomControl: false }).setView([24.08, 89.63], 14);
    m.attributionControl.setPrefix(''); L.control.zoom({ position: 'bottomright' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m; const all = marks.current;
    return () => { m.remove(); all.clear(); map.current = null; fitted.current = ''; };
  }, []);
  useEffect(() => {
    const m = map.current!;
    for (const [id, k] of marks.current) if (!pins.some((p) => p.id === id)) { k.remove(); marks.current.delete(id); }
    for (const p of pins) {
      const k = marks.current.get(p.id);
      if (k) { k.setLatLng([p.lat, p.lng]); k.setTooltipContent(p.label); }
      else marks.current.set(p.id, L.marker([p.lat, p.lng], { title: p.label, alt: p.label, opacity: p.dim ? 0.5 : 1, zIndexOffset: p.kind === 'rider' ? 500 : 0, icon: L.divIcon({ className: '', iconSize: [38, 38], html: `<div class="pin" style="width:38px;height:38px;background:${colour[p.kind]}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${pinSvg[p.kind]}</svg></div>` }) }).bindTooltip(p.label, { direction: 'top', offset: [0, -18] }).on('click', () => picked.current?.(p.id)).addTo(m));
    }
    const key = pins.map((p) => p.id).join();
    if (pins.length && key !== fitted.current) { fitted.current = key; m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [45, 45], maxZoom: 16, animate: false }); }
  }, [pins]);
  useEffect(() => {
    if (!map.current) return; line.current?.remove(); line.current = null; if (!road) return;
    const dash = road.real ? undefined : '2 12';
    line.current = L.layerGroup([L.polyline(road.line, { color: '#fff', weight: 9, opacity: road.real ? 0.9 : 0, interactive: false }), L.polyline(road.line, { color: '#ea580c', weight: 5, dashArray: dash, lineCap: 'round', interactive: false })]).addTo(map.current);
  }, [road]);
  return <div ref={box} className={`w-full overflow-hidden rounded-2xl border border-line ${className}`} />;
}
