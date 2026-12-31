import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isApp } from './native';
import type { Release } from './types';

/** android/.../UpdatePlugin.java */
interface Updates {
  info(): Promise<{ shell: number; code: number; /** a version that did not open here */ bad: number }>;
  ready(): Promise<void>;
  fetch(o: { list: string; sign: string; base: string }): Promise<void>;
  open(): Promise<void>;
  install(o: { url: string; sha: string; size: number }): Promise<{ allowed: boolean }>;
  allowInstall(): Promise<void>;
  addListener(e: 'progress', f: (p: { done: number; all: number }) => void): Promise<PluginListenerHandle>;
}
/** desktop/preload.js offers the same on the PC */
const pc = (window as { sodaiPc?: Omit<Updates, 'addListener'> & { onProgress(f: (p: { done: number; all: number }) => void): () => void } }).sodaiPc;
const phone = registerPlugin<Updates>('SodaiUpdate');
const own = pc ?? phone;
export const canUpdate = isApp || !!pc;
/** Tells the phone that these pages open. Without it the version before comes back. */
export const opened = () => { if (canUpdate) own.ready().catch(() => {}); };

export type How = 'pages' | 'apk' | 'link';
/** pages: opens inside the app. apk: Android installs it over this one. link: a file to fetch by hand (PC). null: nothing to do. */
export async function how(r: Release): Promise<How | null> {
  if (r.code <= __CODE__) return null;
  if (!canUpdate) return pc === undefined && !isApp && r.app === 'pc' ? 'link' : null;
  const i = await own.info().catch(() => null); if (!i || i.bad === r.code) return null;
  if (r.bundle && r.shell != null && r.shell <= i.shell) return 'pages';
  return isApp && r.sha && r.size ? 'apk' : r.url && !(isApp && r.code <= i.shell) ? 'link' : null;
}
export async function run(r: Release, way: How, at: (p: { done: number; all: number }) => void): Promise<'opened' | 'installing' | 'ask'> {
  const h = pc ? pc.onProgress(at) : null, l = pc ? null : await phone.addListener('progress', at);
  try {
    if (way === 'pages') { await own.fetch({ list: r.bundle!.list, sign: r.bundle!.sign, base: r.bundle!.base }); return 'opened'; }
    return (await own.install({ url: r.url, sha: r.sha!, size: r.size! })).allowed ? 'installing' : 'ask';
  } finally { h?.(); l?.remove(); }
}
export const openNew = () => own.open();
export const allowInstall = () => own.allowInstall();
