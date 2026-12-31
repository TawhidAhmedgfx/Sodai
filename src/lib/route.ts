/** The one place that knows who draws our roads. Now: the free OSRM service on OpenStreetMap data, no key and no bill.
    Its public server is for light use. For more traffic set VITE_ROUTE_URL to your own OSRM server; nothing else changes. */
const BASE = (import.meta.env?.VITE_ROUTE_URL as string | undefined) ?? 'https://router.project-osrm.org';
export type LL = { lat: number; lng: number };
export interface Route { line: [number, number][]; km: number; /** false: a straight guess, not a real road */ real: boolean }
const seen = new Map<string, Promise<Route>>();

export function airKm(a: LL, b: LL) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
const guess = (a: LL, b: LL): Route => ({ line: [[a.lat, a.lng], [b.lat, b.lng]], km: airKm(a, b) * 1.3, real: false });

export function route(a: LL, b: LL): Promise<Route> {
  const p = (x: LL) => `${x.lng.toFixed(4)},${x.lat.toFixed(4)}`, key = p(a) + ';' + p(b);
  const old = seen.get(key); if (old) return old;
  const saved = sessionStorage.getItem('road-' + key);
  const job = saved ? Promise.resolve(JSON.parse(saved) as Route) : (async () => {
    try {
      const r = await fetch(`${BASE}/route/v1/driving/${key}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(7000) }), j = await r.json();
      const road = j.routes?.[0]; if (!road) throw 0;
      const out: Route = { line: road.geometry.coordinates.map(([x, y]: [number, number]) => [y, x]), km: road.distance / 1000, real: true };
      try { sessionStorage.setItem('road-' + key, JSON.stringify(out)); } catch { /* full */ }
      return out;
    } catch { seen.delete(key); return guess(a, b); } // asked again next time
  })();
  seen.set(key, job); return job;
}
/** A rickshaw makes about 12 km an hour here */
export const rideMinutes = (km: number) => Math.max(2, Math.round(km / 12 * 60));

export interface Job { id: number; picked: boolean; shop: LL | null; home: LL | null; due: number }
export interface Stop { id: number; kind: 'shop' | 'home' }
/** The order of stops: always the nearest one that is possible now, goods first and then the door.
    An order whose time runs out in 15 minutes goes before distance. `first` is the rider's own choice. */
export function plan(jobs: Job[], at: LL | null, first?: number | null): Stop[] {
  const left = jobs.map((j) => ({ ...j })), out: Stop[] = []; let here = at;
  while (left.length) {
    const cost = (j: Job) => {
      const to = j.picked ? j.home : j.shop, far = here && to ? airKm(here, to) : 50;
      return (j.id === first ? -1e6 : 0) + (j.due - Date.now() < 15 * 60000 ? -1e3 : 0) + far + (j.due - Date.now()) / 3.6e8;
    };
    const j = left.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    out.push({ id: j.id, kind: j.picked ? 'home' : 'shop' }); here = (j.picked ? j.home : j.shop) ?? here;
    if (j.picked) left.splice(left.indexOf(j), 1); else j.picked = true;
  }
  return out;
}

/** Where a point is on a road: how far beside it (metres), how much is left (km), and the rest of the line from there */
export function along(line: [number, number][], p: LL): { off: number; left: number; rest: [number, number][] } {
  const kx = Math.cos(p.lat * Math.PI / 180) * 111.32, ky = 110.57; let best = { off: Infinity, i: 0, at: line[0] };
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i][1] - p.lng) * kx, ay = (line[i][0] - p.lat) * ky, bx = (line[i + 1][1] - p.lng) * kx, by = (line[i + 1][0] - p.lat) * ky, dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), off = Math.hypot(ax + t * dx, ay + t * dy) * 1000;
    if (off < best.off) best = { off, i, at: [line[i][0] + t * (line[i + 1][0] - line[i][0]), line[i][1] + t * (line[i + 1][1] - line[i][1])] };
  }
  const rest = [best.at, ...line.slice(best.i + 1)]; let left = 0;
  for (let i = 0; i < rest.length - 1; i++) left += airKm({ lat: rest[i][0], lng: rest[i][1] }, { lat: rest[i + 1][0], lng: rest[i + 1][1] });
  return { off: best.off, left, rest };
}
