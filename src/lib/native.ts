import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { rpc, URL_, KEY } from './api';
import { forService, lang } from '../lang';

/** Our own Android service (android/.../BackgroundPlugin.java): news and rider location with the screen off */
interface Background {
  start(o: { url: string; key: string; token: string; location: boolean; text: string; voice: boolean; title: string; lang: string; words: string }): Promise<void>;
  stop(): Promise<void>;
  info(): Promise<{ deviceId: string; versionCode: number; batteryFree: boolean; notifications: boolean }>;
  askNotifications(): Promise<{ granted: boolean }>;
  askBattery(): Promise<void>;
  /** ok: false when the phone has no voice for the language */
  speak(o: { text: string }): Promise<{ ok: boolean }>;
  canSpeak(): Promise<{ ok: boolean }>;
  hush(): Promise<void>;
  language(o: { lang: string }): Promise<void>;
  /** Google's listening window. Empty when nothing was understood, an error when the phone has none. */
  listen(o: { lang: string; prompt: string }): Promise<{ text: string }>;
  saveFile(o: { name: string; mime: string; data: string }): Promise<{ where: string }>;
  getVoice(): Promise<void>;
  setBars(o: { top: string; bottom: string; lightTop: boolean; lightBottom: boolean }): Promise<void>;
  addListener(e: 'open', f: (d: { path: string }) => void): Promise<PluginListenerHandle>;
}
export const Bg = registerPlugin<Background>('SodaiBackground');
export const isApp = Capacitor.isNativePlatform();

if (isApp) { document.documentElement.classList.add('in-app'); Bg.language({ lang }).catch(() => {}); }
/** Gives the strips behind the status bar and the gesture bar the colour of what is next to them */
export function paintBars() {
  if (!isApp) return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const colour = (e: Element | null) => (getComputedStyle(e ?? document.body).backgroundColor.match(/[\d.]+/g) ?? ['255', '255', '255']).slice(0, 3).map(Number);
    const hex = (c: number[]) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''), dark = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 150;
    const bars = document.querySelectorAll('[data-bar]'), t = colour(bars[bars.length - 1] ?? null), b = colour(document.querySelector('[data-nav]') ?? bars[bars.length - 1] ?? null);
    Bg.setBars({ top: hex(t), bottom: hex(b), lightTop: dark(t), lightBottom: dark(b) }).catch(() => {});
  }));
}

const stored = (k: string, make: () => string) => { let v = localStorage.getItem(k); if (!v) localStorage.setItem(k, (v = make())); return v; };
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const pushToken = () => stored('sodai-push', random);
export const deviceId = async () => (isApp ? 'android-' + (await Bg.info()).deviceId : 'web-' + stored('sodai-device', random));

export type Pos = { lat: number; lng: number };
export async function getPos(): Promise<Pos> {
  try {
    if (isApp) {
      const p = await Geolocation.requestPermissions({ permissions: ['location'] });
      if (p.location !== 'granted' && p.coarseLocation !== 'granted') throw 0;
      const { coords: c } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 });
      return { lat: c.latitude, lng: c.longitude };
    }
    return await new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 }));
  } catch { throw new Error('লোকেশন পাওয়া যায়নি। ফোনের লোকেশন চালু করে অনুমতি দিন'); }
}

/** One service at a time. It stops itself when the server says there is nothing to wait for. */
let running = '';
export async function keepAwake(uid: string, on: boolean, location: boolean, text: string, voice: boolean) {
  if (!isApp) return;
  const want = on ? uid + location + voice : '';
  if (want === running) return;
  running = want;
  try {
    if (!on) return await Bg.stop();
    await Bg.askNotifications();
    await rpc('register_device', { p_token: pushToken() });
    await Bg.start({ url: URL_, key: KEY, token: pushToken(), location, text, voice, title: 'Sodai চালু আছে', lang, words: forService() });
  } catch (e) { running = ''; console.error(e); }
}
export async function forgetDevice() {
  running = '';
  if (!isApp) return;
  await Bg.stop().catch(() => {});
  await rpc('forget_device', { p_token: pushToken() }).catch(() => {});
}
