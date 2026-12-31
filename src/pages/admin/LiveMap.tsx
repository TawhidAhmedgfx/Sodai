import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { rpc } from '../../lib/api';
import { useData } from '../../lib/app';
import { bd, bn, statusText, tone } from '../../lib/format';
import type { OrderStatus } from '../../lib/types';
import { MapView, type Pin } from '../../ui/map';
import { Failed, Head, Loading } from '../../ui/kit';

interface Live { shops: { id: string; name: string; lat: number; lng: number; open: boolean }[]; riders: { id: string; name: string; lat: number; lng: number; jobs: number }[]; orders: { id: number; status: OrderStatus; shop: string; name: string; area: string; lat: number | null; lng: number | null; late: boolean }[] }
export function LiveMap() {
  const d = useData(() => rpc<Live>('admin_map'), [], 15000), go = useNavigate(), x = d.data;
  const pins = useMemo<Pin[]>(() => !x ? [] : [...x.shops.map((s) => ({ id: 's' + s.id, lat: s.lat, lng: s.lng, kind: 'shop' as const, label: s.name + (s.open ? '' : ' (বন্ধ)'), dim: !s.open })), ...x.orders.filter((o) => o.lat != null).map((o) => ({ id: 'o' + o.id, lat: o.lat!, lng: o.lng!, kind: 'home' as const, label: `#${bd(o.id)} ${o.name}` })), ...x.riders.map((r) => ({ id: 'r' + r.id, lat: r.lat, lng: r.lng, kind: 'rider' as const, label: `${r.name}, হাতে ${bn(r.jobs)}টি` }))], [x]);
  if (!x) return <><Head title="লাইভ ম্যাপ" />{d.error ? <Failed error={d.error} retry={d.reload} /> : <Loading />}</>;
  return <><Head title="লাইভ ম্যাপ" /><div className="mb-3 flex flex-wrap gap-x-5 gap-y-1">{[['#2563eb', 'দোকান', x.shops.length], ['#c2410c', 'অনলাইন রাইডার', x.riders.length], ['#047857', 'চলমান অর্ডার', x.orders.length]].map(([c, t, n]) => <span key={t} className="flex items-center gap-2"><i className="size-3 rounded-full" style={{ background: c as string }} />{t} <b>{bn(n as number)}</b></span>)}</div>
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]"><MapView pins={pins} className="h-[60dvh] lg:h-[calc(100dvh-9rem)]" onPick={(id) => id[0] === 'o' && go('/order/' + id.slice(1))} />
      <div className="space-y-2 lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto">{!x.orders.length && <p className="text-muted">এখন কোনো অর্ডার চলছে না।</p>}{x.orders.map((o) => <Link key={o.id} to={'/order/' + o.id} className="card block p-3"><span className="flex items-center justify-between gap-2"><b>#{bd(o.id)}</b><span className={`chip ${o.late ? 'bg-bad-soft text-bad' : tone(o.status)}`}>{o.late ? 'দেরি হচ্ছে' : statusText[o.status]}</span></span><span className="block truncate text-muted">{o.shop} থেকে {o.name}, {o.area}</span></Link>)}</div></div></>;
}
