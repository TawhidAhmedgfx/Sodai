import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import { Expand, ExternalLink, Layers, LocateFixed, PersonStanding, Shrink } from 'lucide-react';
import { isEn } from '../lang';
import { useApp } from '../lib/app';
import { getPos } from '../lib/native';
import type { Route } from '../lib/route';
import { Sheet, Switch, toast } from './kit';

/** What the map shows. The choice stays for next time and counts for every map of the app. */
type Kind = 'default' | 'satellite' | 'terrain';
interface Look { kind: Kind; names: boolean; traffic: boolean }
const KEY = 'sodai-map', first: Look = { kind: 'default', names: true, traffic: false };
const saved = (): Look => { try { return { ...first, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return first; } };

const free: Record<Kind, [string, L.TileLayerOptions]> = {
  default: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { className: 'map-day', maxNativeZoom: 19, attribution: '© OpenStreetMap' }],
  satellite: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, attribution: 'Esri, Maxar, Earthstar Geographics' }],
  terrain: ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxNativeZoom: 17, attribution: '© OpenStreetMap, SRTM, OpenTopoMap (CC-BY-SA)' }],
};
/** With a key in admin > নিয়ম the pictures come from Google itself. Without one, or if Google refuses, from the free sources above. */
let google: Promise<boolean> | null = null, refused = false;
function loadGoogle(key: string): Promise<boolean> {
  return (google ??= new Promise((ok) => {
    const w = window as unknown as { gm_authFailure: () => void; sodaiGoogle: () => void }, no = () => { refused = true; ok(false); dispatchEvent(new Event('sodai-map')); };
    w.gm_authFailure = no; w.sodaiGoogle = () => { Object.assign(window, { L }); import('leaflet.gridlayer.googlemutant').then(() => ok(true), no); };
    const s = document.createElement('script'); s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=sodaiGoogle&language=${isEn ? 'en' : 'bn'}&region=BD`; s.onerror = no; document.head.append(s); setTimeout(no, 12000);
  }));
}
type Mutant = L.GridLayer & { addGoogleLayer(n: string): void };

/** Roads and names of Bera, drawn over the satellite picture */
async function drawNames(to: L.LayerGroup, m: L.Map) {
  const { roads, names } = (await import('../lib/bera-map.json')).default as { roads: number[][]; names: [string, string, number, number, number][] };
  const canvas = L.canvas({ padding: 0.3 }), wide = [0, 5, 3.5, 2, 1.2];
  for (const [k, ...d] of roads) {
    const line: [number, number][] = []; let a = 0, b = 0; for (let i = 0; i < d.length; i += 2) { a += d[i]; b += d[i + 1]; line.push([a / 1e5, b / 1e5]); }
    L.polyline(line, { renderer: canvas, color: k === 1 ? '#ffd766' : '#ffffff', weight: wide[k], opacity: k < 3 ? 0.9 : 0.6, interactive: false }).addTo(to);
  }
  const marks = names.map(([bn, en, lat, lng, r]) => { const e = document.createElement('span'); e.className = 'map-name'; e.textContent = (isEn && en) || bn; return [r, L.marker([lat, lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: e }) })] as const; });
  const show = () => { const z = m.getZoom(); for (const [r, k] of marks) if (z >= (r === 1 ? 10 : r === 2 ? 13 : 15)) k.addTo(to); else k.remove(); };
  show(); m.on('zoomend', show); to.on('remove', () => { m.off('zoomend', show); marks.forEach(([, k]) => k.remove()); });
}

/** Buttons that belong to every map: kind of map, my place, whole screen */
export function MapTools({ map, box, at }: { map: RefObject<L.Map | null>; box: RefObject<HTMLDivElement | null>; at?: () => { lat: number; lng: number } }) {
  const { settings } = useApp(), [look, setLook] = useState(saved), [open, setOpen] = useState(false), [big, setBig] = useState(false), [real, setReal] = useState(false), [, again] = useState(0), me = useRef<L.CircleMarker>(null), key = settings.google_key;
  useEffect(() => { const f = () => { setReal(false); again((n) => n + 1); }; addEventListener('sodai-map', f); return () => removeEventListener('sodai-map', f); }, []);
  useEffect(() => { let on = true; if (key && !refused) loadGoogle(key).then((ok) => on && setReal(ok && !refused)); return () => { on = false; }; }, [key]);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const g = L.layerGroup().addTo(m); let gone = false;
    if (real) {
      const layer = (L.gridLayer as unknown as { googleMutant(o: object): Mutant }).googleMutant({ type: { default: 'roadmap', satellite: look.names ? 'hybrid' : 'satellite', terrain: 'terrain' }[look.kind], maxZoom: 21 });
      if (look.traffic) layer.addGoogleLayer('TrafficLayer'); layer.addTo(g);
    } else {
      const [url, o] = free[look.kind]; L.tileLayer(url, { ...o, maxZoom: 20 }).addTo(g).bringToBack();
      if (look.kind === 'satellite' && look.names) { const n = L.layerGroup().addTo(g); drawNames(n, m).then(() => gone && n.remove(), () => {}); }
    }
    return () => { gone = true; g.eachLayer((x) => x.remove()); g.remove(); };
  }, [look, real]); // eslint-disable-line
  useEffect(() => {
    const e = box.current; if (!e) return; e.classList.toggle('map-big', big); map.current?.invalidateSize();
    if (!big) return; document.body.style.overflow = 'hidden'; const k = (x: KeyboardEvent) => x.key === 'Escape' && setBig(false); addEventListener('keydown', k);
    return () => { document.body.style.overflow = ''; removeEventListener('keydown', k); };
  }, [big]); // eslint-disable-line
  const set = (p: Partial<Look>) => { const n = { ...look, ...p }; localStorage.setItem(KEY, JSON.stringify(n)); setLook(n); };
  const here = async () => { try { const p = await getPos(); me.current?.remove(); me.current = L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map.current!); map.current!.setView([p.lat, p.lng], 17); } catch (e) { toast((e as Error).message, '', undefined, true); } };
  const mid = () => { const c = at?.() ?? map.current!.getCenter(); return `${c.lat.toFixed(6)},${c.lng.toFixed(6)}`; }, z = 15, x = 24541, y = 14124;
  const pic: Record<Kind, string> = { default: `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, satellite: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, terrain: `https://a.tile.opentopomap.org/${z}/${x}/${y}.png` };
  const tool = 'grid size-11 place-items-center rounded-full bg-card text-ink shadow-md';
  return <><div className="map-tools absolute right-2.5 top-2.5 z-[500] grid gap-2">
      <button type="button" className={tool} aria-label="ম্যাপের ধরন" onClick={() => setOpen(true)}><Layers className="size-5" /></button>
      <button type="button" className={tool} aria-label={big ? 'ম্যাপ ছোট করুন' : 'ম্যাপ বড় করুন'} onClick={() => setBig(!big)}>{big ? <Shrink className="size-5" /> : <Expand className="size-5" />}</button>
      <button type="button" className={tool} aria-label="আমার জায়গা দেখান" onClick={here}><LocateFixed className="size-5" /></button></div>
    {open && createPortal(<Sheet title="ম্যাপের ধরন" onClose={() => setOpen(false)}>
      <div className="grid grid-cols-3 gap-3">{([['default', 'সাধারণ'], ['satellite', 'স্যাটেলাইট'], ['terrain', 'উঁচু-নিচু']] as const).map(([k, t]) => <button type="button" key={k} aria-pressed={look.kind === k} onClick={() => set({ kind: k })} className="text-center"><img src={pic[k]} alt="" className={`mx-auto aspect-square w-full rounded-2xl object-cover ${look.kind === k ? 'ring-4 ring-brand' : 'border border-line'}`} /><span className={`mt-1.5 block font-medium ${look.kind === k ? 'text-brand-ink' : ''}`}>{t}</span></button>)}</div>
      <div className="mt-5 divide-y divide-line border-t border-line">
        {look.kind === 'satellite' && <div className="flex min-h-14 items-center justify-between"><span className="font-medium">রাস্তা ও জায়গার নাম</span><Switch label="রাস্তা ও জায়গার নাম" on={look.names} set={(names) => set({ names })} /></div>}
        {real && <div className="flex min-h-14 items-center justify-between"><span className="font-medium">রাস্তার জ্যাম</span><Switch label="রাস্তার জ্যাম" on={look.traffic} set={(traffic) => set({ traffic })} /></div>}
        <a className="flex min-h-14 items-center gap-3 font-medium" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + mid()}><PersonStanding className="size-5 text-brand-ink" /><span className="flex-1">রাস্তার আসল ছবি (Street View)</span><ExternalLink className="size-4 text-muted" /></a>
        <a className="flex min-h-14 items-center gap-3 font-medium" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query=' + mid()}><Layers className="size-5 text-brand-ink" /><span className="flex-1">এই জায়গা Google Maps এ খুলুন</span><ExternalLink className="size-4 text-muted" /></a></div></Sheet>, document.body)}</>;
}

export interface Pin { id: string; lat: number; lng: number; kind: 'shop' | 'home' | 'rider'; label: string; dim?: boolean }
const pinSvg = {
  shop: '<path d="M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6"/>', home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', rider: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l3-9h5l4 9M9 8H6"/>',
};
const colour = { shop: '#2563eb', home: '#047857', rider: '#c2410c' }; // same as the role colours
const icon = (p: Pin, live: boolean) => L.divIcon({ className: '', iconSize: [40, 40], html: `<div class="pin ${live ? 'pin-live' : ''}" style="width:40px;height:40px;background:${colour[p.kind]}"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${pinSvg[p.kind]}</svg></div>` });
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A rider glides from one report to the next instead of jumping. More than a kilometre is a jump. */
function glide(k: L.Marker, to: L.LatLng, ms: number) {
  const from = k.getLatLng(), t0 = performance.now(), id = ((k as unknown as { run?: number }).run = Math.random());
  const flip = k.getElement()?.querySelector('svg'); if (flip && Math.abs(to.lng - from.lng) > 2e-5) flip.style.transform = to.lng < from.lng ? 'scaleX(-1)' : '';
  if (calm() || from.distanceTo(to) > 1000 || from.distanceTo(to) < 1) { k.setLatLng(to); return; }
  const step = (t: number) => { if ((k as unknown as { run?: number }).run !== id) return; const f = Math.min(1, (t - t0) / ms); k.setLatLng([from.lat + (to.lat - from.lat) * f, from.lng + (to.lng - from.lng) * f]); if (f < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
/** road: what is still ahead. A guessed road is drawn dashed. live: the id of a pin that moves. */
export function MapView({ pins, road, live, className = 'h-64', onPick }: { onPick?: (id: string) => void; pins: Pin[]; road?: Pick<Route, 'line' | 'real'> | null; live?: string; className?: string }) {
  const line = useRef<L.LayerGroup>(null), picked = useRef(onPick); picked.current = onPick;
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), marks = useRef(new Map<string, L.Marker>()), fitted = useRef('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const m = L.map(inner.current!, { attributionControl: true, zoomControl: false }).setView([24.08, 89.63], 14);
    m.attributionControl.setPrefix(''); L.control.zoom({ position: 'bottomright' }).addTo(m);
    map.current = m; setReady(true); const all = marks.current;
    return () => { m.remove(); all.clear(); map.current = null; fitted.current = ''; setReady(false); };
  }, []);
  useEffect(() => {
    const m = map.current!;
    for (const [id, k] of marks.current) if (!pins.some((p) => p.id === id)) { k.remove(); marks.current.delete(id); }
    for (const p of pins) {
      const k = marks.current.get(p.id);
      if (k) { if (p.kind === 'rider') glide(k, L.latLng(p.lat, p.lng), 4500); else k.setLatLng([p.lat, p.lng]); k.setTooltipContent(p.label); }
      else marks.current.set(p.id, L.marker([p.lat, p.lng], { title: p.label, alt: p.label, opacity: p.dim ? 0.5 : 1, zIndexOffset: p.kind === 'rider' ? 500 : 0, icon: icon(p, p.id === live) }).bindTooltip(p.label, { direction: 'top', offset: [0, -18] }).on('click', () => picked.current?.(p.id)).addTo(m));
    }
    const key = pins.map((p) => p.id).join();
    if (pins.length && key !== fitted.current) { fitted.current = key; m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [45, 45], maxZoom: 16, animate: false }); }
  }, [pins, live]);
  useEffect(() => {
    if (!map.current) return; line.current?.remove(); line.current = null; if (!road) return;
    const dash = road.real ? undefined : '2 12';
    line.current = L.layerGroup([L.polyline(road.line, { color: '#fff', weight: 10, opacity: road.real ? 0.95 : 0, interactive: false }), L.polyline(road.line, { color: '#1a73e8', weight: 6, dashArray: dash, lineCap: 'round', interactive: false })]).addTo(map.current);
  }, [road]);
  return <div ref={box} className={`relative isolate w-full overflow-hidden rounded-2xl border border-line ${className}`}><div ref={inner} className="size-full" />{ready && <MapTools map={map} box={box} at={pins[0] && (() => pins.find((p) => p.kind === 'home') ?? pins[0])} />}</div>;
}
