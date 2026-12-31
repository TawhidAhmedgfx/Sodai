import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigation } from 'lucide-react';
import { Geolocation } from '@capacitor/geolocation';
import { rpc } from '../lib/api';
import { useApp, useData } from '../lib/app';
import { bn, clock } from '../lib/format';
import { isApp } from '../lib/native';
import { airKm, along, rideMinutes, route, type LL, type Route } from '../lib/route';
import type { OrderFull } from '../lib/types';
import { MapView, type Pin } from './map';

/** The rider's own phone knows best where it is */
function useOwnPlace(on: boolean) {
  const [at, set] = useState<LL | null>(null);
  useEffect(() => {
    if (!on) return; const o = { enableHighAccuracy: true, timeout: 20000, maximumAge: 3000 };
    if (!isApp) { const w = navigator.geolocation?.watchPosition((p) => set({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, o); return () => navigator.geolocation?.clearWatch(w); }
    let id = '', dead = false;
    Geolocation.watchPosition(o, (p) => p && set({ lat: p.coords.latitude, lng: p.coords.longitude })).then((x) => { id = x; if (dead) Geolocation.clearWatch({ id }); }, () => {});
    return () => { dead = true; if (id) Geolocation.clearWatch({ id }); };
  }, [on]);
  return at;
}

/** The way that is left, minutes, and a rider who moves. Everybody on the order sees the same. */
export function Track({ o }: { o: OrderFull }) {
  const { me } = useApp(), rider = me!.role === 'rider', moving = !!o.rider && ['accepted', 'ready', 'assigned', 'picked'].includes(o.status);
  const seen = useData(async () => moving && !rider ? rpc<{ lat: number | null; lng: number | null; age: number } | null>('track', { o: o.id }) : null, [o.id, moving, rider], 5000).data, own = useOwnPlace(rider && moving);
  const shop: LL | null = o.shop.lat ? { lat: o.shop.lat, lng: o.shop.lng! } : null, home: LL | null = o.lat ? { lat: o.lat, lng: o.lng! } : null;
  const at = own ?? (seen?.lat != null ? { lat: seen.lat, lng: seen.lng! } : o.rider?.lat ? { lat: o.rider.lat, lng: o.rider.lng! } : null), to = o.status === 'picked' ? home : shop;
  const pins = useMemo<Pin[]>(() => [
    ...(shop ? [{ id: 's', ...shop, kind: 'shop' as const, label: o.shop.name }] : []), ...(home ? [{ id: 'h', ...home, kind: 'home' as const, label: 'ডেলিভারির জায়গা' }] : []),
    ...(at && o.rider ? [{ id: 'r', ...at, kind: 'rider' as const, label: o.rider.name }] : []),
  ], [shop?.lat, shop?.lng, home?.lat, home?.lng, at?.lat, at?.lng]); // eslint-disable-line
  // The road is asked for once, and again only when the rider took another way
  const [road, setRoad] = useState<Route | null>(null), asked = useRef({ key: '', t: 0 });
  const key = `${at && to && moving ? 'r' : 'p'}${o.status === 'picked'}`;
  useEffect(() => {
    const from = moving && at && to ? at : shop, end = moving && at && to ? to : home; if (!from || !end) { setRoad(null); return; }
    const off = road && asked.current.key === key ? along(road.line, from).off : Infinity;
    if (off < 90 || (asked.current.key === key && Date.now() - asked.current.t < 15000)) return;
    asked.current = { key, t: Date.now() }; let on = true; route(from, end).then((r) => { if (on) setRoad(r); }); return () => { on = false; };
  }, [key, at?.lat, at?.lng, shop?.lat, home?.lat]); // eslint-disable-line
  const go = moving && at && to, rest = useMemo(() => go && road ? along(road.line, at) : null, [road, at?.lat, at?.lng, !!go]), shown = useMemo(() => road && { real: road.real, line: rest ? rest.rest : road.line }, [road, rest]); // eslint-disable-line
  if (!pins.length || (!o.rider && !road)) return null;
  const km = go ? (rest ? (road!.real ? rest.left : rest.left * 1.3) : airKm(at, to) * 1.3) : road?.km ?? null, mins = go && km != null ? rideMinutes(km) : null, close = go && km != null && km < 0.12;
  const age = rider ? 0 : seen?.age ?? null, live = age != null && age < 45, name = o.status === 'picked' ? 'h' : 's', when = clock(new Date(Date.now() + (mins ?? 0) * 60000).toISOString());
  return <section aria-label="ম্যাপ" className="card overflow-hidden">
    <div className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0">{close ? <b className="block text-xl">{name === 'h' ? 'বাড়ির কাছে এসে গেছে' : 'দোকানের কাছে এসে গেছে'}</b> : mins != null ? <><b className="block text-2xl">{`আর ${bn(mins)} মিনিট`}</b><span className="text-muted">{name === 'h' ? `${when} নাগাদ বাড়ি পৌঁছাবে` : `${when} নাগাদ দোকানে পৌঁছাবে`}</span></> : <b className="block text-lg">দোকান থেকে বাড়ি</b>}</div>
      {km != null && <span className="shrink-0 text-right"><b className="block text-lg">{km < 1 ? `${bn(Math.max(10, Math.round(km * 100) * 10))} মিটার` : `${bn(Math.round(km * 10) / 10)} কিমি`}</b>{!road?.real && <span className="text-muted">আনুমানিক</span>}</span>}</div>
    <div className="[&>div]:rounded-none [&>div]:border-x-0"><MapView pins={pins} road={shown} live={live ? 'r' : undefined} className="h-72" /></div>
    {o.rider && moving && !rider && <p className="flex items-center gap-2 px-4 py-2.5">{!at ? 'রাইডারের লোকেশন এখনো পাওয়া যায়নি' : live ? <><span className="live-dot" />লাইভ, রাইডার এখন এখানে</> : <span className="text-warn">{age != null && age >= 60 ? `${bn(Math.floor(age / 60))} মিনিট আগের জায়গা। রাইডারের ইন্টারনেট নেই মনে হয়।` : 'রাইডারের জায়গা খোঁজা হচ্ছে'}</span>}</p>}
    {rider && to && <div className="p-3"><a className="btn btn-main w-full" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}&travelmode=driving&dir_action=navigate`}><Navigation className="size-5" />Google Maps এ রাস্তা দেখান</a></div>}
  </section>;
}
