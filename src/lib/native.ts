import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { rpc, URL_, KEY } from './api';

/** Our own Android service (android/.../BackgroundPlugin.java): news and rider location with the screen off */
interface Background {
  start(o: { url: string; key: string; token: string; location: boolean; text: string }): Promise<void>;
  stop(): Promise<void>;
  info(): Promise<{ deviceId: string; versionCode: number; batteryFree: boolean; notifications: boolean }>;
  askNotifications(): Promise<{ granted: boolean }>;
  askBattery(): Promise<void>;
  addListener(e: 'open', f: (d: { path: string }) => void): Promise<PluginListenerHandle>;
}
export const Bg = registerPlugin<Background>('SodaiBackground');
export const isApp = Capacitor.isNativePlatform();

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
export async function keepAwake(uid: string, on: boolean, location: boolean, text: string) {
  if (!isApp) return;
  const want = on ? uid + location : '';
  if (want === running) return;
  running = want;
  try {
    if (!on) return await Bg.stop();
    await Bg.askNotifications();
    await rpc('register_device', { p_token: pushToken() });
    await Bg.start({ url: URL_, key: KEY, token: pushToken(), location, text });
  } catch (e) { running = ''; console.error(e); }
}
export async function forgetDevice() {
  running = '';
  if (!isApp) return;
  await Bg.stop().catch(() => {});
  await rpc('forget_device', { p_token: pushToken() }).catch(() => {});
}
