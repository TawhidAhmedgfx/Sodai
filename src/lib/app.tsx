import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { sb, rows, rpc } from './api';
import { isEn, ts } from '../lang';
import { forgetDevice, isApp, keepAwake, paintBars } from './native';
import { isAdminApp, isPc } from './what';
import { say } from './voice';
import { toast, closeTop } from '../ui/kit';
import type { Area, Category, Note, Profile, Rider, Settings, Shop } from './types';

interface Ctx {
  ready: boolean; error: string; me: Profile | null; shop: Shop | null; rider: Rider | null; settings: Settings; areas: Area[]; cats: Category[];
  notes: Note[]; unread: number; reload: () => Promise<void>; readAll: () => void; logout: () => Promise<void>; prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void;
}
export interface Prefs { theme: 'auto' | 'light' | 'dark'; size: number; sound: boolean; /** null: never touched, so on */ voice: boolean | null; guide: boolean }
const C = createContext<Ctx>(null!);
export const useApp = () => useContext(C);

/** Anything that shows live data listens to this */
export const refresh = () => window.dispatchEvent(new Event('sodai-refresh'));

let audio: AudioContext | null = null;
function ding(times: number) {
  try {
    audio ??= new AudioContext(); audio.resume();
    for (let i = 0; i < times; i++) for (const [f, d] of [[880, 0], [1175, 0.13]]) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.5 + d;
      o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.3);
    }
  } catch { /* no sound on this device */ }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null | undefined>();
  const [base, setBase] = useState<{ settings: Settings; areas: Area[]; cats: Category[] } | null>(null);
  const [mine, setMine] = useState<{ me: Profile | null; shop: Shop | null; rider: Rider | null; open: number } | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState('');
  const [prefs, setP] = useState<Prefs>(() => { try { return { theme: 'auto', size: 16, sound: true, voice: null, guide: true, ...JSON.parse(localStorage.getItem('sodai-prefs') ?? '{}') }; } catch { return { theme: 'auto', size: 16, sound: true, voice: null, guide: true }; } });
  // The colours follow the account. Until it is loaded they stay as they were last time.
  const role = mine ? mine.me?.role ?? (isAdminApp ? 'admin' : 'customer') : document.documentElement.dataset.role ?? 'customer';
  const sound = useRef(true); sound.current = prefs.sound;
  const voice = useRef(false); voice.current = prefs.voice ?? true;

  useEffect(() => {
    localStorage.setItem('sodai-prefs', JSON.stringify(prefs));
    document.documentElement.style.fontSize = prefs.size + 'px';
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const set = () => { document.documentElement.classList.toggle('dark', prefs.theme === 'dark' || (prefs.theme === 'auto' && (role === 'admin' || mq.matches))); paintBars(); };
    document.documentElement.dataset.role = role; localStorage.setItem('sodai-role', role);
    set(); mq.addEventListener('change', set); return () => mq.removeEventListener('change', set);
  }, [prefs, role]);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? null));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    if (uid === undefined) return;
    try {
      const [s, a, c, near] = await Promise.all([
        rows<Settings>(sb.from('app_settings').select().single()), rows<Area[]>(sb.from('areas').select().order('id')), rows<Category[]>(sb.from('categories').select().order('sort')), rows<{ area_id: number; bazar_id: number }[]>(sb.from('area_bazars').select().order('rank')),
      ]);
      let m = { me: null as Profile | null, shop: null as Shop | null, rider: null as Rider | null, open: 0 };
      if (uid) {
        const me = await rows<Profile | null>(sb.from('profiles').select().eq('id', uid).maybeSingle());
        if (!me) { await sb.auth.signOut({ scope: 'local' }); return; }
        const [shop, rider, open] = await Promise.all([
          me.role === 'seller' ? rows<Shop>(sb.from('shops').select().eq('id', uid).single()) : null,
          me.role === 'rider' ? rows<Rider>(sb.from('riders').select().eq('id', uid).single()) : null,
          me.role === 'admin' ? 0 : sb.from('orders').select('id', { count: 'exact', head: true }).is('closed_at', null).or(`customer_id.eq.${uid},shop_id.eq.${uid},rider_id.eq.${uid}`).then((r) => r.count ?? 0),
        ]);
        m = { me, shop, rider, open };
      }
      const of = new Map<number, number[]>(); for (const n of near) of.set(n.area_id, [...(of.get(n.area_id) ?? []), n.bazar_id]);
      // The admin edits these names, so he always sees them as they are stored
      const en = isEn && m.me?.role !== 'admin';
      setBase({ settings: s, cats: en ? c.map((x) => ({ ...x, name: ts(x.name) })) : c, areas: a.map((x) => ({ ...x, ...(en && x.name_en && { name: x.name_en, aliases: [...x.aliases, x.name] }), bazars: x.kind === 'bazar' ? [x.id, ...(of.get(x.id) ?? [])] : of.get(x.id) ?? [] })) }); setMine(m); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [uid]);
  useEffect(() => { setMine(null); load(); }, [load]);
  useEffect(() => { const f = () => load(); addEventListener('sodai-refresh', f); return () => removeEventListener('sodai-refresh', f); }, [load]);

  // News: realtime, plus a look every 25 seconds in case the connection dropped
  const last = useRef(0);
  useEffect(() => {
    setNotes([]); last.current = 0;
    if (!uid) return;
    let dead = false;
    const look = async () => {
      const { data: raw } = await sb.from('notifications').select().order('id', { ascending: false }).limit(50).eq('user_id', uid);
      if (dead || !raw) return;
      const data = (raw as Note[]).map((n) => ({ ...n, title: ts(n.title), body: ts(n.body) }));
      const fresh = data.filter((n) => n.id > last.current && !n.read), first = last.current === 0;
      setNotes(data);
      if (data[0]) last.current = data[0].id; else last.current ||= -1;
      if (fresh.some((n) => n.kind === 'chat')) rpc('got_messages').catch(() => {});
      if (!first && fresh.length) {
        // The open order page shows its own news
        for (const n of fresh.slice(0, 3)) if (!n.order_id || !location.hash.startsWith('#/order/' + n.order_id)) toast(n.title, n.body, n.order_id ? '/order/' + n.order_id : undefined);
        if (document.visibilityState === 'visible') {
          const loud = fresh.find((n) => ['new_order', 'offer'].includes(n.kind)), top = loud ?? fresh[0];
          if (sound.current) ding(loud ? 3 : 1);
          // After the bell, so that both can be heard. Without a Bangla voice the bell alone has to do.
          if (voice.current && top.kind !== 'chat') setTimeout(() => say(`${top.title}। ${['offer', 'queue', 'arrived', 'fare'].includes(top.kind) ? top.body : ''}`), loud ? 1600 : 600);
        }
        // On the PC the window is often behind other windows
        if (isPc && !document.hasFocus()) for (const n of fresh.slice(0, 3)) new Notification(n.title, { body: n.body }).onclick = () => { window.focus(); if (n.order_id) location.hash = '#/order/' + n.order_id; };
        refresh();
      }
    };
    look();
    const ch = sb.channel('news-' + uid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + uid }, look).subscribe();
    const t = setInterval(look, 25000);
    const wake = () => { if (document.visibilityState === 'visible') { look(); refresh(); } };
    document.addEventListener('visibilitychange', wake);
    return () => { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', wake); sb.removeChannel(ch); };
  }, [uid]);

  // Android: stay reachable while there is work, and only then
  const { me = null, shop = null, rider = null, open = 0 } = mine ?? {};
  const awake = !!me && me.status !== 'banned' && (!!shop?.is_open || !!rider?.is_online || open > 0);
  useEffect(() => {
    if (mine && me) keepAwake(me.id, awake, me.role === 'rider' && (!!rider?.is_online || open > 0),
      me.role === 'seller' ? 'দোকান খোলা। নতুন অর্ডার এলে জানাব' : me.role === 'rider' ? 'আপনি অনলাইন। ডাক এলে জানাব' : 'আপনার অর্ডারের খবর জানাব', prefs.voice ?? true);
  }, [mine, awake, prefs.voice]);
  useEffect(() => {
    if (!isApp) return;
    const h = CapApp.addListener('backButton', ({ canGoBack }) => { if (closeTop()) return; if (canGoBack) history.back(); else CapApp.exitApp(); });
    return () => { h.then((x) => x.remove()); };
  }, []);

  const logout = async () => { if (rider?.is_online) await rpc('set_online', { p_on: false }).catch(() => {}); await forgetDevice(); await sb.auth.signOut({ scope: 'local' }); };
  const readAll = useCallback(() => { setNotes((n) => (n.some((x) => !x.read) ? n.map((x) => ({ ...x, read: true })) : n)); rpc('read_notifications').catch(() => {}); }, []);
  return (
    <C.Provider value={{ ready: !!base && !!mine, error: base && mine ? '' : error, me, shop, rider, settings: base?.settings ?? ({} as Settings), areas: base?.areas ?? [], cats: base?.cats ?? [],
      notes, unread: notes.filter((n) => !n.read).length, reload: load, readAll, logout, prefs, setPrefs: (p) => setP((o) => ({ ...o, ...p })) }}>{children}</C.Provider>
  );
}

/** Loads data, keeps the old data on screen while loading again, reloads on refresh() and every `every` ms */
export function useData<T>(fn: () => Promise<T>, deps: unknown[], every = 0) {
  const [s, set] = useState<{ data?: T; error: string }>({ error: '' });
  const run = useRef(fn); run.current = fn;
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const t = ++turn.current;
    try { const data = await run.current(); if (t === turn.current) set({ data, error: '' }); }
    catch (e) { if (t === turn.current) set((o) => ({ ...o, error: (e as Error).message })); }
  }, []);
  useEffect(() => { reload(); }, deps); // eslint-disable-line
  useEffect(() => {
    addEventListener('sodai-refresh', reload);
    const t = every ? setInterval(() => document.visibilityState === 'visible' && reload(), every) : 0;
    return () => { removeEventListener('sodai-refresh', reload); clearInterval(t); };
  }, [every, reload]);
  return { ...s, reload };
}

/** Runs one action at a time, shows its error, then refreshes everything */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const act = async <T,>(fn: () => Promise<T>, done?: string): Promise<T | undefined> => {
    if (busy) return;
    setBusy(true);
    try { const r = await fn(); if (done) toast(done); refresh(); return r; }
    catch (e) { toast((e as Error).message, '', undefined, true); refresh(); }
    finally { setBusy(false); }
  };
  return { busy, act };
}
