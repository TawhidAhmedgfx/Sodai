import { createClient } from '@supabase/supabase-js';
import { bnOf, ts } from '../lang';

export const URL_ = import.meta.env.VITE_SUPABASE_URL as string;
export const KEY = import.meta.env.VITE_SUPABASE_KEY as string; // the public key, safe to ship
export const sb = createClient(URL_, KEY, { auth: { storageKey: 'sodai-auth', detectSessionInUrl: false } });

const offline = 'ইন্টারনেট পাওয়া যাচ্ছে না। সংযোগ দেখে আবার চেষ্টা করুন';
const plain = 'কাজটি হয়নি। আবার চেষ্টা করুন';
/** Database messages written for people have code P0001. Anything else gets a plain sentence. */
export function say(e: { code?: string; message?: string } | null): string {
  if (e?.code === 'P0001') return ts(e.message!);
  if (!navigator.onLine || /fetch|network|load failed/i.test(e?.message ?? '')) return offline;
  console.error(e);
  return plain;
}

export async function rpc<T = void>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (typeof args.p_reason === 'string') args = { ...args, p_reason: bnOf(args.p_reason) };
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(say(error));
  return data as T;
}
/** Awaits a query and returns its rows, or throws a readable message */
export async function rows<T>(q: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(say(error));
  return data as T;
}

type Session = { access_token: string; refresh_token: string };
export async function account<T = { session: Session }>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.functions.invoke('account', { body });
  if (error) throw new Error(navigator.onLine ? plain : offline);
  if (data.error) throw new Error(ts(data.error));
  return data as T;
}
export async function useSession_(s: Session) {
  const { error } = await sb.auth.setSession(s);
  if (error) throw new Error(plain);
}

/** Shrinks a photo on the phone, so it also goes through on a slow line */
async function shrink(file: File, max: number, quality = 0.82): Promise<Blob> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(file); } catch { throw new Error('ছবিটি খোলা যাচ্ছে না। অন্য ছবি দিন'); }
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('ছবিটি খোলা যাচ্ছে না। অন্য ছবি দিন');
  return blob;
}
async function put(bucket: string, path: string, blob: Blob) {
  const { error } = await sb.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error(navigator.onLine ? 'ছবি পাঠানো যায়নি। আবার চেষ্টা করুন' : offline);
}
/** Uploads a public photo (product, shop, face, QR) and returns its address */
export async function uploadPhoto(file: File, uid: string, max = 900): Promise<string> {
  const path = `${uid}/${Date.now()}.jpg`;
  await put('photos', path, await shrink(file, max));
  return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
}
/** Chat pictures are private: only the two people of the talk can open them */
export async function sendChatPhoto(file: File, order: number, uid: string): Promise<string> {
  const path = `${order}/${uid}/${crypto.randomUUID()}.jpg`;
  await put('chat', path, await shrink(file, 1100, 0.7));
  return path;
}
export async function chatPhoto(path: string): Promise<string> {
  const { data, error } = await sb.storage.from('chat').createSignedUrl(path, 3600);
  if (error) throw new Error('ছবি আসেনি');
  return data.signedUrl;
}
