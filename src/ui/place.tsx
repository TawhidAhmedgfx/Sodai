import { useMemo, useRef, useState, useEffect } from 'react';
import L from 'leaflet';
import { Check, ChevronDown, LocateFixed, MapPin, Search, Store } from 'lucide-react';
import { findPlaces } from '../../shared/geo';
import { useAct, useApp } from '../lib/app';
import { getPos, type Pos } from '../lib/native';
import type { Area } from '../lib/types';
import { Go, Sheet } from './kit';
import { MicButton } from './easy';
import { MapTools } from './map';

/** Bera Bazar on OpenStreetMap. Only where the map opens when nothing better is known. */
const START: Pos = { lat: 24.0827, lng: 89.6198 };
export const placeSub = (a: Area) => [a.union_name, a.ward].filter(Boolean).join(', ');

/** One field that opens a search over all villages and bazars. With `many` it picks several. */
export function PlaceField({ label, value, set, many, only, hint }: { label: string; value: number[]; set: (v: number[]) => void; many?: boolean; only?: 'bazar'; hint?: string }) {
  const { areas } = useApp(), [open, setOpen] = useState(false), names = value.map((i) => areas.find((a) => a.id === i)?.name).filter(Boolean).join(', ');
  return <div><span className="mb-1 block font-semibold">{label}</span>
    <button type="button" onClick={() => setOpen(true)} aria-label={`${label}: ${names || 'বাছুন'}`} className="input flex items-center gap-2 text-left"><MapPin className="size-5 shrink-0 text-brand-ink" /><span className={`min-w-0 flex-1 ${names ? '' : 'text-muted'}`}>{names || 'নাম লিখে খুঁজুন'}</span><ChevronDown className="size-5 shrink-0 text-muted" /></button>
    {hint && <span className="mt-1 block text-[.95rem] text-muted">{hint}</span>}
    {open && <PlaceSheet title={label} value={value} many={many} only={only} close={() => setOpen(false)} set={(v) => { set(v); if (!many) setOpen(false); }} />}</div>;
}
export function PlaceSheet({ title, value, set, close, many, only }: { title: string; value: number[]; set: (v: number[]) => void; close: () => void; many?: boolean; only?: 'bazar' }) {
  const { areas } = useApp(), [q, setQ] = useState('');
  const pool = useMemo(() => areas.filter((a) => (a.active || value.includes(a.id)) && (!only || a.kind === only)).sort((a, b) => +value.includes(b.id) - +value.includes(a.id) || +(b.kind === 'bazar') - +(a.kind === 'bazar') || +(b.fare != null) - +(a.fare != null)), [areas, only]); // eslint-disable-line
  const list = findPlaces(pool, q, 60);
  return <Sheet title={title} onClose={close}>
    <div className="relative mb-2"><Search className="absolute left-3.5 top-3.5 size-5 text-muted" /><input type="search" autoFocus aria-label="গ্রাম বা বাজার খুঁজুন" className="input pl-11 pr-12" placeholder="বাংলা বা English এ লিখুন" value={q} onChange={(e) => setQ(e.target.value)} />{!q && <MicButton prompt="গ্রাম বা বাজারের নাম বলুন" onText={(t) => setQ(t.replace(/[।.?!]+$/, ''))} className="!absolute right-0.5 top-0.5" />}</div>
    <div className="h-[48dvh] overflow-y-auto" role="listbox" aria-multiselectable={many}>{list.map((a) => { const on = value.includes(a.id); return <button key={a.id} type="button" role="option" aria-selected={on} onClick={() => set(many ? (on ? value.filter((i) => i !== a.id) : [...value, a.id]) : [a.id])} className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2 text-left">
      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${on ? 'bg-brand-btn text-white' : 'bg-brand-soft text-brand-ink'}`}>{on ? <Check className="size-5" /> : a.kind === 'bazar' ? <Store className="size-5" /> : <MapPin className="size-5" />}</span>
      <span className="min-w-0"><b className="block truncate">{a.name}</b><span className="block truncate text-[.95rem] text-muted">{placeSub(a)}</span></span></button>; })}
      {!list.length && <p className="py-8 text-center text-muted">এই নামে কিছু পাওয়া যায়নি। কাছের গ্রাম বা বাজার বাছুন, ঠিকানায় নিজের গ্রামের নাম লিখে দিন।</p>}</div>
    {many && <button type="button" className="btn btn-main mt-4 w-full" disabled={!value.length} onClick={close}>ঠিক আছে</button>}</Sheet>;
}

/** GPS with one tap, or drag the pin / tap the map */
export function PinField({ label, value, set, hint, near, guide }: { guide?: string; label: string; value: Pos | null; set: (p: Pos | null) => void; hint?: string; near?: number | null }) {
  const [open, setOpen] = useState(false), { act, busy } = useAct();
  return <div><span className="mb-1 block font-semibold">{label}</span>
    {value ? <div className="flex items-center gap-2 rounded-xl bg-good-soft px-3 py-1.5 font-medium text-good"><Check className="size-5 shrink-0" /><span className="flex-1">জায়গা ঠিক করা আছে</span><button type="button" className="min-h-11 px-2 font-semibold underline underline-offset-4" onClick={() => setOpen(true)}>ম্যাপে দেখুন</button></div>
      : <div data-guide={guide} className="grid grid-cols-2 gap-2"><Go type="button" busy={busy} className="btn-line px-2" onClick={() => act(async () => set(await getPos()))}><LocateFixed className="size-5 text-brand-ink" />এখানে আছি</Go><button type="button" className="btn btn-line px-2" onClick={() => setOpen(true)}><MapPin className="size-5 text-brand-ink" />ম্যাপে দেখাই</button></div>}
    {hint && <span className="mt-1 block text-[.95rem] text-muted">{hint}</span>}
    {open && <PinSheet title={label} value={value} near={near} close={() => setOpen(false)} set={(p) => { set(p); setOpen(false); }} />}</div>;
}
function PinSheet({ title, value, near, set, close }: { title: string; value: Pos | null; near?: number | null; set: (p: Pos | null) => void; close: () => void }) {
  const { areas } = useApp(), { act, busy } = useAct(), box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), mark = useRef<L.Marker>(null), frame = useRef<HTMLDivElement>(null), [ready, setReady] = useState(false);
  const [pos, setPos] = useState<Pos>(() => { if (value) return value; const a = areas.find((x) => x.id === near), b = [a, ...(a?.bazars ?? []).map((i) => areas.find((x) => x.id === i))].find((x) => x?.lat != null); return b ? { lat: b.lat!, lng: b.lng! } : START; });
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false }).setView([pos.lat, pos.lng], value ? 17 : 15); m.attributionControl.setPrefix(''); L.control.zoom({ position: 'bottomright' }).addTo(m);
    const icon = L.divIcon({ className: '', iconSize: [44, 54], iconAnchor: [22, 52], html: '<svg width="44" height="54" viewBox="0 0 44 54"><path d="M22 1a20 20 0 0 0-20 20c0 14 20 32 20 32s20-18 20-32A20 20 0 0 0 22 1z" fill="var(--brand-btn)" stroke="#fff" stroke-width="2.5"/><circle cx="22" cy="21" r="7.5" fill="#fff"/></svg>' });
    const k = L.marker([pos.lat, pos.lng], { draggable: true, autoPan: true, icon, title: 'টেনে সরান', alt: 'আপনার জায়গা' }).addTo(m);
    k.on('dragend', () => { const p = k.getLatLng(); setPos({ lat: p.lat, lng: p.lng }); }); m.on('click', (e) => { k.setLatLng(e.latlng); setPos({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    map.current = m; mark.current = k; setReady(true); const t = setTimeout(() => m.invalidateSize(), 250); return () => { clearTimeout(t); m.remove(); };
  }, []); // eslint-disable-line
  return <Sheet title={title} onClose={close}><p className="mb-3 text-muted">পিনটা টেনে, বা ম্যাপে চাপ দিয়ে ঠিক জায়গায় বসান।</p>
    <div ref={frame} className="relative isolate h-[46dvh] w-full overflow-hidden rounded-2xl border border-line"><div ref={box} className="size-full" />{ready && <MapTools map={map} box={frame} at={() => pos} />}</div>
    <Go type="button" busy={busy} className="btn-line mt-3 w-full" onClick={() => act(async () => { const p = await getPos(); setPos(p); mark.current?.setLatLng([p.lat, p.lng]); map.current?.setView([p.lat, p.lng], 17); })}><LocateFixed className="size-5 text-brand-ink" />আমি এখন যেখানে আছি</Go>
    <div className={`mt-3 grid gap-3 ${value ? 'grid-cols-[1fr_2fr]' : ''}`}>{value && <button type="button" className="btn btn-bad" onClick={() => set(null)}>বাদ দিন</button>}<button type="button" className="btn btn-main" onClick={() => set(pos)}>এই জায়গা ঠিক আছে</button></div></Sheet>;
}
