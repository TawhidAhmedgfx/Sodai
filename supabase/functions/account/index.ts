// Accounts with phone number + 6 digit PIN.
// The real password is an HMAC of phone + PIN with a secret pepper, so a PIN can only be tried
// through this function, which counts wrong tries. It does its own checks, so verify_jwt is off.
import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
const anon = () => createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, opts);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });

class Stop extends Error {}
async function rpc(fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await admin.rpc(fn, args);
  if (error) { if (error.code === 'P0001') throw new Stop(error.message); throw new Error(fn + ': ' + error.message); }
  return data;
}
async function limit(key: string, max: number, minutes: number, text: string) {
  if (!(await rpc('svc_try', { p_key: key, p_max: max, p_minutes: minutes }))) throw new Stop(text);
}
const mail = (phone: string) => `${phone}@phone.sodai.invalid`;
let pepper = '';
async function password(phone: string, pin: string) {
  pepper ||= await rpc('svc_pepper');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(phone + ':' + pin));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function checkPin(pin: unknown): string {
  if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) throw new Stop('PIN ৬ সংখ্যার হবে');
  const step = new Set([...pin].slice(1).map((c, i) => +c - +pin[i]));
  if (step.size === 1 && [0, 1, -1].includes([...step][0])) throw new Stop('এই PIN খুব সহজ। অন্য PIN দিন');
  return pin;
}
async function signIn(phone: string, pin: string) {
  const { data, error } = await anon().auth.signInWithPassword({ email: mail(phone), password: await password(phone, pin) });
  if (error && error.code !== 'invalid_credentials') throw new Error('signIn: ' + error.message);
  return data?.session ? { access_token: data.session.access_token, refresh_token: data.session.refresh_token } : null;
}
async function caller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data } = await admin.auth.getUser(token);
  if (!data.user) throw new Stop('আগে লগইন করুন');
  const { data: p } = await admin.from('profiles').select('id, role, status, phone').eq('id', data.user.id).single();
  if (!p || p.status === 'banned') throw new Stop('আগে লগইন করুন');
  return p;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'none';
    const phone = String(b.phone ?? '');

    if (b.action === 'login') {
      if (!/^01[3-9]\d{8}$/.test(phone) || !/^\d{6}$/.test(String(b.pin ?? ''))) throw new Stop('নম্বর বা PIN ঠিক নেই');
      await limit('login-ip:' + ip, 100, 15, 'একটু পরে আবার চেষ্টা করুন');
      await limit('login:' + phone, 6, 15, 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন');
      const session = await signIn(phone, b.pin);
      if (!session) throw new Stop('নম্বর বা PIN ঠিক নেই');
      const { data: p } = await admin.from('profiles').select('status, status_reason').eq('phone', phone).single();
      if (!p || p.status === 'banned') {
        await admin.auth.admin.signOut(session.access_token);
        throw new Stop('অ্যাকাউন্টটি ব্যান করা হয়েছে। কারণ: ' + (p?.status_reason ?? '-'));
      }
      await rpc('svc_clear_try', { p_key: 'login:' + phone });
      return reply({ session });
    }

    if (b.action === 'register') {
      const pin = checkPin(b.pin);
      const form = b.form ?? {};
      await limit('reg-try:' + ip, 60, 60, 'একটু পরে আবার চেষ্টা করুন');
      await rpc('svc_check_register', { p: form });
      await limit('reg:' + ip, 20, 60, 'এই নেটওয়ার্ক থেকে অনেক অ্যাকাউন্ট খোলা হয়েছে। এক ঘণ্টা পরে চেষ্টা করুন');
      const { data, error } = await admin.auth.admin.createUser({ email: mail(form.phone), password: await password(form.phone, pin), email_confirm: true });
      if (error?.code === 'email_exists') throw new Stop('এই নম্বরে অ্যাকাউন্ট আছে। লগইন করুন');
      if (error || !data.user) throw new Error('createUser: ' + error?.message);
      try { await rpc('svc_register', { p_user: data.user.id, p: form }); }
      catch (e) { await admin.auth.admin.deleteUser(data.user.id); throw e; }
      return reply({ session: await signIn(form.phone, pin) });
    }

    if (b.action === 'change_pin') {
      const me = await caller(req);
      const pin = checkPin(b.new_pin);
      await limit('login:' + me.phone, 6, 15, 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন');
      if (!(await signIn(me.phone, String(b.pin ?? '')))) throw new Stop('পুরোনো PIN ঠিক নেই');
      const { error } = await admin.auth.admin.updateUserById(me.id, { password: await password(me.phone, pin) });
      if (error) throw new Error('updateUser: ' + error.message);
      await rpc('svc_clear_try', { p_key: 'login:' + me.phone });
      return reply({ session: await signIn(me.phone, pin) });
    }

    if (b.action === 'reset_pin') {
      const me = await caller(req);
      if (me.role !== 'admin' || me.status !== 'active') throw new Stop('এই কাজের অনুমতি নেই');
      const { data: t } = await admin.from('profiles').select('id, phone, role').eq('id', String(b.user_id)).single();
      if (!t || t.role === 'admin') throw new Stop('এই অ্যাকাউন্ট বদলানো যাবে না');
      let pin = '';
      while (!pin) {
        const n = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
        try { pin = checkPin(n); } catch { /* too easy, take another */ }
      }
      const { error } = await admin.auth.admin.updateUserById(t.id, { password: await password(t.phone, pin) });
      if (error) throw new Error('updateUser: ' + error.message);
      await rpc('svc_clear_try', { p_key: 'login:' + t.phone });
      await admin.from('moderation_log').insert({ admin_id: me.id, user_id: t.id, action: 'reset_pin' });
      return reply({ pin });
    }
    throw new Stop('অজানা কাজ');
  } catch (e) {
    if (e instanceof Stop) return reply({ error: e.message });
    console.error(e);
    return reply({ error: 'সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন' });
  }
});

