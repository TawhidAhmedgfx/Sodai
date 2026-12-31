// Full order test. Runs only on the private test database (see tools/test-db.sh), never on the live one.
// Run: bash tools/test-db.sh && TEST_PIN=... SB_KEY=... node tests/api.test.mjs TESTADMIN1
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
const env = { VITE_SUPABASE_URL: process.env.SB_URL ?? 'http://127.0.0.1:54321', VITE_SUPABASE_KEY: process.env.SB_KEY };
assert.match(env.VITE_SUPABASE_URL, /127\.0\.0\.1/, 'not on the live database');
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: WebSocket } });
const call = async (c, body) => { const { data, error } = await c.functions.invoke('account', { body }); if (error) throw error; return data; };
const rpc = async (c, f, a = {}) => { const { data, error } = await c.rpc(f, a); if (error) throw new Error(error.message); return data; };
const fails = async (name, p, re) => { let m = ''; try { const r = await p; m = r?.error?.message ?? r?.error ?? ''; } catch (e) { m = e.message; } assert.match(String(m), re ?? /./, name + ' should fail, got: ' + m); ok(name); };
let n = 0; const ok = (t) => console.log('ok', ++n, t);
const PIN = process.env.TEST_PIN; // any 6 digits, kept out of the repository
const reg = async (form, pin = PIN) => { const c = mk(); const r = await call(c, { action: 'register', pin, form: { device: 'test-device-' + form.phone, ...form } }); if (r.error) throw new Error(r.error); await c.auth.setSession(r.session); return c; };

const pub = mk();
const { data: areas } = await pub.from('areas').select(); const { data: cats } = await pub.from('categories').select();
const A = areas.find((a) => a.name === 'দক্ষিণ বনগ্রাম').id, B = areas.find((a) => a.name === 'বেড়া বাজার').id, cat = (x) => cats.find((c) => c.name.includes(x)).id;
const admin = await reg({ role: 'admin', name: 'Test Admin', phone: '01900000001', admin_code: process.argv[2] }); ok('admin with code');
await fails('admin code works once', reg({ role: 'admin', name: 'Bad Admin', phone: '01900000009', admin_code: process.argv[2] }), /কোড/);
const cust = await reg({ role: 'customer', name: 'টেস্ট কাস্টমার', phone: '01900000002', area_id: A, address: 'স্কুলের পাশে', local_name: 'মিলন' });
const other = await reg({ role: 'customer', name: 'অন্য কাস্টমার', phone: '01900000003', area_id: A, address: 'x y z' });
const seller = await reg({ role: 'seller', name: 'টেস্ট সেলার', phone: '01900000004', area_id: B, address: 'বাজার রোড', shop_name: 'টেস্ট স্টোর', category_id: cat('মুদি'), nid: '1234567890', bkash: '01900000044', lat: 24.08, lng: 89.63 });
const rider = await reg({ role: 'rider', name: 'টেস্ট রাইডার', phone: '01900000005', area_id: B, nid: '1234567891', areas: [A, B] });
const rider2 = await reg({ role: 'rider', name: 'রাইডার দুই', phone: '01900000006', area_id: B, nid: '1234567892', areas: [A] }); ok('five accounts');
const uid = async (c) => (await c.auth.getUser()).data.user.id;
const [S, R, R2, C] = await Promise.all([seller, rider, rider2, cust].map(uid));
await fails('same phone', reg({ role: 'customer', name: 'Again', phone: '01900000002', area_id: A }), /অ্যাকাউন্ট আছে/);
await fails('easy pin', reg({ role: 'customer', name: 'Again', phone: '01900000007', area_id: A }, '123456'), /সহজ/);
await fails('wrong pin', call(mk(), { action: 'login', phone: '01900000002', pin: '111222' }), /ঠিক নেই/);
assert.ok((await call(mk(), { action: 'login', phone: '01900000002', pin: PIN })).session); ok('login');

// Products, before approval
const add = (o) => seller.from('products').insert({ shop_id: S, category_id: cat('চাল'), unit: '১ কেজি', price: 70, ...o }).select().single();
const rice = (await add({ name: 'মিনিকেট চাল' })).data; assert.ok(rice);
const search = async (q) => (await rpc(pub, 'search_products', { q })).map((x) => x.name);
assert.deepEqual(await search('চাল'), []); ok('pending shop is hidden');
await admin.from('app_settings').update({ wallet_enabled: true }).eq('id', true); // the free phase is tested at the end
await fails('pending seller cannot top up', rpc(seller, 'request_topup', { p_amount: 100, p_trx: 'ABC12345' }), /অনুমোদন/);
await admin.from('app_settings').update({ evening_add: 0 }).eq('id', true); // the clock must not change the sums below
for (const u of [S, R, R2]) await rpc(admin, 'admin_set_status', { p_user: u, p_status: 'active' }); ok('approved');
for (const q of ['চাল', 'chal', 'rice', 'cha', 'মিনি', 'CHAL']) assert.ok((await search(q)).includes('মিনিকেট চাল'), q); ok('search in Bangla, Banglish, English, partial');
await fails('banned word', add({ name: 'গোল্ড সিগারেট' }), /নিষেধ/);
const med = (await add({ name: 'নাপা', category_id: cat('ফার্মেসি') })).data; assert.equal(med.status, 'pending'); ok('medicine waits for admin');
await fails('seller cannot approve product', seller.from('products').update({ status: 'active' }).eq('id', med.id));
await rpc(admin, 'admin_set_product', { p_id: med.id, p_status: 'active' });
assert.ok((await search('oshudh')).includes('নাপা')); ok('medicine visible after approval');
const egg = (await add({ name: 'ডিম', price: 12, category_id: cat('মাংস') })).data;

// Nobody may reach past their own rows
await fails('customer cannot raise own status', cust.from('profiles').update({ role: 'admin' }).eq('id', C));
await fails('customer cannot use admin functions', rpc(cust, 'admin_set_status', { p_user: S, p_status: 'banned', p_reason: 'xx' }), /অনুমতি/);
await fails('customer cannot use service functions', rpc(cust, 'svc_pepper'));
assert.equal((await cust.from('profiles').select()).data.length, 1); assert.equal((await cust.from('private_info').select()).data.length, 1); assert.equal((await pub.from('profiles').select()).data ?? null, null); ok('others stay private');
await seller.from('wallets').update({ balance: 9999 }).eq('shop_id', S); assert.equal((await seller.from('wallets').select().single()).data.balance, 0); ok('wallet is safe');
await cust.from('products').update({ price: 1 }).eq('id', rice.id); assert.equal((await pub.from('products').select().eq('id', rice.id).single()).data.price, 70); ok('price is safe');

// Order
const items = [{ id: rice.id, qty: 2 }, { id: egg.id, qty: 4 }];
const place = (c = cust, o = {}) => rpc(c, 'place_order', { p_shop: S, p_items: items, p_area: A, p_address: 'স্কুলের পাশে', ...o });
await fails('closed shop', place(), /বন্ধ/);
await seller.from('shops').update({ is_open: true }).eq('id', S);
await fails('price check', place(cust, { p_expect: 5 }), /দাম/);
await fails('bad quantity', place(cust, { p_items: [{ id: rice.id, qty: -3 }] }));
assert.equal(await rpc(pub, 'quote_fare', { p_shop: S, p_area: A, p_lat: 24.1, p_lng: 89.65 }), 50); ok('fare by distance'); // 3.0 km * 1.3 * 10 + 10
const o = await place(cust, { p_expect: 208 }); ok('order ' + o);
await fails('stranger cannot see order', rpc(other, 'get_order', { o }), /পাওয়া যায়নি/);
assert.equal((await rpc(seller, 'get_order', { o })).code, null);
const code = (await rpc(cust, 'get_order', { o })).code; assert.match(code, /^\d{4}$/); ok('only the customer has the code');
await fails('ready before accept', rpc(seller, 'mark_ready', { o }));
await rpc(seller, 'accept_order', { o, p_minutes: 30 }); await rpc(seller, 'mark_ready', { o });
await fails('customer cannot cancel after packing', rpc(cust, 'cancel_order', { o }), /প্যাকিং/);
assert.equal(await rpc(seller, 'call_riders', { o }), 0); ok('no rider online');
await rpc(rider, 'set_online', { p_on: true, p_lat: 24.081, p_lng: 89.631 }); await rpc(rider2, 'set_online', { p_on: true, p_lat: 24.09, p_lng: 89.64 });
const near = await rpc(seller, 'nearby_riders', { o }); assert.deepEqual(near.map((r) => r.id), [R, R2]); ok('nearest rider first');
assert.equal(await rpc(seller, 'call_riders', { o }), 2);
assert.equal((await rpc(rider, 'rider_offers')).length, 1);
const both = await Promise.allSettled([rpc(rider, 'answer_offer', { o, p_yes: true }), rpc(rider2, 'answer_offer', { o, p_yes: true })]);
assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1); ok('two riders at once: one gets it');
const won = both[0].status === 'fulfilled' ? rider : rider2, lost = won === rider ? rider2 : rider;
await fails('other rider cannot tick', rpc(lost, 'tick_handover', { o }));
await fails('code before handover', rpc(won, 'complete_delivery', { o, p_code: code }));
await rpc(won, 'tick_handover', { o }); assert.equal((await rpc(seller, 'get_order', { o })).status, 'assigned'); assert.ok((await rpc(seller, 'get_order', { o })).arrived_at);
await rpc(seller, 'tick_handover', { o }); const g = await rpc(cust, 'get_order', { o }); assert.equal(g.status, 'picked'); assert.ok(g.rider.phone && g.rider.lat); ok('rider arrived, shop handed over, customer sees rider');
// following the rider: only the people of this order, one message when he is near, faster reports while he works
{ const tr = await rpc(cust, 'track', { o }); assert.ok(tr.lat && tr.age < 60); assert.equal(await rpc(won === rider ? rider2 : rider, 'track', { o }), null); assert.ok((await pub.rpc('track', { o })).error);
  if (g.lat != null) { const nb = async () => (await cust.from('notifications').select().eq('order_id', o).eq('title', 'রাইডার কাছে এসে গেছে')).data.length;
    await rpc(won, 'set_online', { p_on: true, p_lat: g.lat + 0.01, p_lng: g.lng }); assert.equal(await nb(), 0); for (const d of [0.002, 0.001]) await rpc(won, 'set_online', { p_on: true, p_lat: g.lat + d, p_lng: g.lng }); assert.equal(await nb(), 1); ok('customer hears once that the rider is near'); }
  await rpc(won, 'register_device', { p_token: 'f'.repeat(48) }); assert.equal((await rpc(pub, 'device_poll', { p_token: 'f'.repeat(48) })).every, 5); ok('rider can be followed'); }
assert.equal(await rpc(won, 'complete_delivery', { o, p_code: code === '0000' ? '0001' : '0000' }), false);
assert.equal(await rpc(won, 'complete_delivery', { o, p_code: code }), true); await rpc(seller, 'confirm_cash', { o });
assert.equal((await seller.from('wallets').select().single()).data.balance, -3); ok('delivered, commission 3');

// Direct call, refuse, release, return
const o2 = await place(cust, { p_items: [{ id: rice.id, qty: 5 }] }); await rpc(seller, 'accept_order', { o: o2 }); await rpc(seller, 'mark_ready', { o: o2 });
await rpc(seller, 'call_riders', { o: o2, p_rider: R2 }); assert.equal((await rpc(rider, 'rider_offers')).length, 0);
await rpc(rider2, 'answer_offer', { o: o2, p_yes: false }); await rpc(seller, 'call_riders', { o: o2, p_rider: R }); await rpc(rider, 'answer_offer', { o: o2, p_yes: true });
await rpc(rider, 'release_order', { o: o2, p_reason: 'চাকা পাংচার' }); await rpc(seller, 'call_riders', { o: o2 }); await rpc(rider, 'answer_offer', { o: o2, p_yes: true });
await rpc(rider, 'tick_handover', { o: o2 }); await rpc(seller, 'tick_handover', { o: o2 }); await rpc(rider, 'return_order', { o: o2, p_reason: 'বাড়িতে কেউ নেই' });
assert.equal((await seller.from('wallets').select().single()).data.balance, -3); ok('returned order has no commission');

// Wallet
await rpc(seller, 'request_topup', { p_amount: 100, p_trx: 'test trx 99' }); await fails('same TrxID', rpc(seller, 'request_topup', { p_amount: 100, p_trx: 'TESTTRX99' }), /আগে/);
const t = (await admin.from('topups').select().eq('status', 'pending')).data[0]; await rpc(admin, 'admin_decide_topup', { p_id: t.id, p_ok: true });
await fails('top up only once', rpc(admin, 'admin_decide_topup', { p_id: t.id, p_ok: true })); assert.equal((await seller.from('wallets').select().single()).data.balance, 97); ok('wallet top up');

// Background service
const token = 'x'.repeat(40); await rpc(cust, 'register_device', { p_token: token }); const o3 = await place(); await rpc(seller, 'accept_order', { o: o3 });
let poll = await rpc(pub, 'device_poll', { p_token: token }); assert.equal(poll.items.length, 1); assert.equal(poll.keep, true); poll = await rpc(pub, 'device_poll', { p_token: token }); assert.equal(poll.items.length, 0); ok('background news once');
await rpc(cust, 'cancel_order', { o: o3 }); await rpc(cust, 'forget_device', { p_token: token });

// Warnings, ban, new PIN
for (const w of [1, 2, 3]) assert.equal(await rpc(admin, 'admin_warn', { p_user: S, p_reason: 'দেরি ' + w }), w);
assert.equal((await seller.from('profiles').select().single()).data.status, 'restricted'); assert.deepEqual(await search('চাল'), []); ok('three warnings restrict');
await rpc(admin, 'admin_set_status', { p_user: S, p_status: 'active' }); assert.ok((await search('চাল')).length); ok('unlock');
await rpc(admin, 'admin_set_status', { p_user: S, p_status: 'banned', p_reason: 'নকল পণ্য' });
await fails('banned login', call(mk(), { action: 'login', phone: '01900000004', pin: PIN }), /ব্যান/);
await fails('banned NID', reg({ role: 'rider', name: 'New Name', phone: '01900000008', area_id: B, nid: '1234567890', areas: [A] }), /খোলা যাবে না/);
await fails('banned bKash number', reg({ role: 'customer', name: 'New Name', phone: '01900000044', area_id: B }), /খোলা যাবে না/);
await fails('banned device', reg({ role: 'customer', name: 'New Name', phone: '01900000008', area_id: B, device: 'test-device-01900000004' }), /খোলা যাবে না/);
await rpc(admin, 'admin_set_status', { p_user: S, p_status: 'active' }); assert.ok((await call(mk(), { action: 'login', phone: '01900000004', pin: PIN })).session); ok('unban');
await fails('customer cannot reset PIN', call(cust, { action: 'reset_pin', user_id: S }), /অনুমতি/);
const np = await call(admin, { action: 'reset_pin', user_id: C }); assert.match(np.pin, /^\d{6}$/); assert.ok((await call(mk(), { action: 'login', phone: '01900000002', pin: np.pin })).session); ok('admin resets PIN');
// ===== 1.1: places and the free phase =====
const far = areas.find((a) => a.name === 'যদুপুর' && a.union_name === 'মাশুমদিয়া').id, idOf = (n) => areas.find((a) => a.name === n).id;
await seller.from('shops').update({ is_open: true }).eq('id', S);
await fails('no fare yet: a pin is needed', place(cust, { p_area: far }), /ম্যাপে/);
const c1 = await reg({ role: 'customer', name: 'নতুন কাস্টমার', phone: '01900000010', area_id: far, address: 'মসজিদের পাশে' });
const byPin = await place(c1, { p_area: far, p_lat: 24.0, p_lng: 89.65 }); assert.ok((await rpc(c1, 'get_order', { o: byPin })).fare > 100); await rpc(c1, 'cancel_order', { o: byPin }); ok('with a pin the distance makes the fare');
await admin.from('app_settings').update({ wallet_enabled: false }).eq('id', true); await rpc(admin, 'admin_adjust_wallet', { p_shop: S, p_amount: -500, p_note: 'test' });
const bal = (await seller.from('wallets').select().single()).data.balance; assert.ok(bal < -50);
const o4 = await place(c1, { p_area: A }); await rpc(seller, 'accept_order', { o: o4 }); await rpc(seller, 'mark_ready', { o: o4 });
// this rider only picked C&B Bazar: he is not called for a shop in Bera Bazar until he adds that bazar
const r3 = await reg({ role: 'rider', name: 'রাইডার তিন', phone: '01900000011', area_id: B, nid: '1234567899', areas: [idOf('সিএন্ডবি বাজার')] }); await rpc(admin, 'admin_set_status', { p_user: await uid(r3), p_status: 'active' }); await rpc(r3, 'set_online', { p_on: true });
await rpc(rider, 'set_online', { p_on: false }); await rpc(rider2, 'set_online', { p_on: false }); assert.equal(await rpc(seller, 'call_riders', { o: o4 }), 0); await fails('rider of another bazar', rpc(r3, 'answer_offer', { o: o4, p_yes: true }), /খালি নেই/);
await rpc(r3, 'set_rider_areas', { p_areas: [B] }); assert.equal((await rpc(r3, 'rider_offers')).length, 1); await rpc(r3, 'answer_offer', { o: o4, p_yes: true }); ok('riders are matched by bazar');
await rpc(r3, 'tick_handover', { o: o4 }); await rpc(seller, 'tick_handover', { o: o4 }); assert.equal(await rpc(r3, 'complete_delivery', { o: o4, p_code: (await rpc(c1, 'get_order', { o: o4 })).code }), true);
assert.equal((await seller.from('wallets').select().single()).data.balance, bal); assert.equal((await rpc(seller, 'get_order', { o: o4 })).commission, 0); ok('free phase: no commission, no limit'); await fails('free phase: no top up', rpc(seller, 'request_topup', { p_amount: 100, p_trx: 'FREE123456' }), /ফ্রি/);
const s2 = await reg({ role: 'seller', name: 'দুই সেলার', phone: '01900000012', area_id: idOf('সিএন্ডবি বাজার'), shop_name: 'সিএন্ডবি স্টোর', category_id: cat('মুদি'), nid: '1234567888' }); const S2 = await uid(s2); await rpc(admin, 'admin_set_status', { p_user: S2, p_status: 'active' });
await s2.from('products').insert({ shop_id: S2, category_id: cat('চাল'), unit: '১ কেজি', price: 10, name: 'মোটা চাল' }); await s2.from('shops').update({ is_open: true }).eq('id', S2);
const first = async (near) => (await rpc(pub, 'search_products', { q: 'চাল', near }))[0].shop_name; assert.equal(await first(A), 'টেস্ট স্টোর'); assert.equal(await first(idOf('সানিলা')), 'সিএন্ডবি স্টোর'); ok('shops of the nearest bazar come first');
const save = (c, p) => rpc(c, 'admin_save_place', { p }); await fails('customer cannot edit places', save(cust, { name: 'xx', kind: 'para' }), /অনুমতি/); await fails('seller cannot write places', seller.from('areas').insert({ name: 'zz', kind: 'para' }));
const np1 = await save(admin, { name: 'নতুন পাড়া টেস্ট', kind: 'para', union_name: 'বেড়া পৌরসভা', fare: 25, aliases: ['notun test'], bazars: [idOf('বেড়া বাজার'), idOf('সিএন্ডবি বাজার')], verified: true });
assert.deepEqual((await pub.from('area_bazars').select().eq('area_id', np1).order('rank')).data.map((x) => x.bazar_id), [idOf('বেড়া বাজার'), idOf('সিএন্ডবি বাজার')]); await fails('same name twice', save(admin, { name: 'নতুন পাড়া টেস্ট', kind: 'para', union_name: 'বেড়া পৌরসভা' }), /আছে/);
await fails('a used bazar stays a bazar', save(admin, { id: B, name: 'বেড়া বাজার', kind: 'village', union_name: 'বেড়া পৌরসভা' }), /বাজার/);
await c1.from('profiles').update({ area_id: np1 }).eq('id', await uid(c1)); await rpc(admin, 'admin_merge_places', { p_from: np1, p_to: A });
assert.equal((await c1.from('profiles').select().single()).data.area_id, A); const merged = (await pub.from('areas').select().eq('id', A).single()).data; assert.ok(merged.aliases.includes('নতুন পাড়া টেস্ট') && merged.fare === 20); ok('merge moves people and keeps the old name findable');
await fails('customer cannot merge', rpc(cust, 'admin_merge_places', { p_from: A, p_to: B }), /অনুমতি/);
// ===== 1.2: live queue, early accept, fare =====
await admin.from('app_settings').update({ evening_add: 0 }).eq('id', true);
for (const [c, u] of [[rider, R], [rider2, R2]]) { await rpc(c, 'set_rider_areas', { p_areas: [B] }); await rpc(c, 'set_online', { p_on: true, p_lat: 24.081, p_lng: 89.631 }); }
const Q = (c) => rpc(c, 'rider_queue'), O = (c, o) => rpc(c, 'get_order', { o }), inQ = async (c, o) => (await Q(c)).find((x) => x.id === o);
const q1 = await place(c1); assert.equal(await inQ(rider, q1), undefined); await rpc(seller, 'accept_order', { o: q1, p_minutes: 60 });
let row = await inQ(rider, q1); assert.ok(row && !row.taken && !row.packed && row.items.length === 2); ok('queue shows an order as soon as the shop accepts');
assert.equal(row.customer_name, undefined); assert.equal(row.customer_phone, undefined); ok('queue hides who the customer is');
await fails('customer cannot read the queue', Q(cust), /অনুমতি/);
const race = await Promise.allSettled([rider, rider2, r3].map((c) => rpc(c, 'answer_offer', { o: q1, p_yes: true }))); assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1); ok('three riders at once: one lock, one winner');
const W = [rider, rider2, r3][race.findIndex((x) => x.status === 'fulfilled')], X = W === rider ? rider2 : rider; row = await inQ(X, q1); assert.equal(row.taken, true); assert.equal(row.address, null); ok('others see it as taken');
await fails('taken order says so', rpc(X, 'answer_offer', { o: q1, p_yes: true }), /আরেকজন/); assert.equal((await O(seller, q1)).status, 'accepted'); assert.ok((await O(seller, q1)).rider.phone); ok('shop gets the rider while packing');
await rpc(seller, 'mark_ready', { o: q1 }); assert.equal((await O(seller, q1)).status, 'assigned'); await rpc(W, 'tick_handover', { o: q1 }); await rpc(seller, 'tick_handover', { o: q1 }); assert.equal(await inQ(X, q1), undefined); ok('handed over orders leave the queue');
await rpc(W, 'complete_delivery', { o: q1, p_code: (await O(c1, q1)).code });
// bargaining
const q2 = await place(c1); await fails('no bargaining before the shop accepts', rpc(c1, 'propose_fare', { o: q2, p_amount: 10 }), /আর ভাড়া/);
await rpc(seller, 'accept_order', { o: q2, p_minutes: 60, p_fare: 40, p_reason: '২৫ কেজির বেশি' }); let f2 = await O(c1, q2); assert.deepEqual([f2.fare, f2.fare_ask, f2.fare_by, f2.fare_reason], [20, 40, 'seller', '২৫ কেজির বেশি']); ok('shop asks a new fare while accepting');
await fails('nobody takes an order without a settled fare', rpc(rider, 'answer_offer', { o: q2, p_yes: true }), /ঠিক হচ্ছে/); await fails('no call without a settled fare', rpc(seller, 'call_riders', { o: q2 }), /ভাড়া/); await fails('stranger cannot bargain', rpc(other, 'propose_fare', { o: q2, p_amount: 5 }), /পাওয়া/); await fails('not twice in a row', rpc(seller, 'propose_fare', { o: q2, p_amount: 50 }), /অপেক্ষা/); await fails('cannot agree with oneself', rpc(seller, 'answer_fare', { o: q2, p_yes: true }), /অন্যজনের/);
await rpc(c1, 'propose_fare', { o: q2, p_amount: 25 }); await rpc(seller, 'propose_fare', { o: q2, p_amount: 35 }); await rpc(c1, 'propose_fare', { o: q2, p_amount: 30 }); await fails('two rounds at most', rpc(seller, 'propose_fare', { o: q2, p_amount: 33 }), /দুইবার/);
await rpc(seller, 'answer_fare', { o: q2, p_yes: true }); f2 = await O(c1, q2); assert.deepEqual([f2.fare, f2.fare_by, f2.offers.length], [30, null, 4]); ok('agreed after two rounds');
await rpc(rider, 'answer_offer', { o: q2, p_yes: true });
await rpc(rider, 'release_order', { o: q2, p_reason: 'চাকা' }); assert.deepEqual([(await O(seller, q2)).status, (await O(seller, q2)).rider], ['accepted', null]); ok('rider can step back while packing'); await rpc(c1, 'cancel_order', { o: q2 });
const q3 = await place(c1); await rpc(seller, 'accept_order', { o: q3, p_minutes: 60 }); await rpc(rider, 'answer_offer', { o: q3, p_yes: true }); await fails('shop cannot lower the fare of a rider', rpc(seller, 'propose_fare', { o: q3, p_amount: 10 }), /কমানো/); await rpc(c1, 'propose_fare', { o: q3, p_amount: 15 });
await fails('a lower fare needs the rider', rpc(seller, 'answer_fare', { o: q3, p_yes: true }), /রাইডার/); await fails('no handover before the fare', rpc(seller, 'tick_handover', { o: q3 }), /ভাড়া/); await rpc(rider, 'answer_fare', { o: q3, p_yes: true }); assert.equal((await O(seller, q3)).fare_rider_ok, true); await rpc(seller, 'answer_fare', { o: q3, p_yes: true }); assert.equal((await O(rider, q3)).fare, 15); ok('rider agrees, shop confirms'); await rpc(c1, 'cancel_order', { o: q3 });
const q4 = await place(c1); await rpc(seller, 'accept_order', { o: q4, p_minutes: 60, p_fare: 90 }); await rpc(seller, 'mark_ready', { o: q4 }); await rpc(c1, 'answer_fare', { o: q4, p_yes: false }); assert.deepEqual([(await O(c1, q4)).status, (await O(c1, q4)).close_reason], ['cancelled', 'ভাড়ায় মিল হয়নি']); ok('no deal: free cancel, even when packed');
const q5 = await place(c1); await rpc(seller, 'accept_order', { o: q5, p_minutes: 60, p_fare: 90 }); await rpc(seller, 'answer_fare', { o: q5, p_yes: false }); assert.deepEqual([(await O(c1, q5)).fare, (await O(c1, q5)).fare_by], [20, null]); ok('the shop can take its question back'); await rpc(c1, 'cancel_order', { o: q5 });
// evening
const h = new Date(Date.now() + 6 * 3600e3).getUTCHours(); await admin.from('app_settings').update({ evening_add: 7, evening_from: h, evening_to: (h + 2) % 24 }).eq('id', true); const qf = () => rpc(pub, 'quote_fare', { p_shop: S, p_area: A }); assert.equal(await qf(), 27);
await admin.from('app_settings').update({ evening_from: (h + 3) % 24, evening_to: (h + 5) % 24 }).eq('id', true); assert.equal(await qf(), 20); ok('evening charge only in the evening'); await admin.from('app_settings').update({ evening_from: 18, evening_to: 5, evening_add: 0 }).eq('id', true);
// up to three at once
const many = []; for (const c of [c1, c1, cust, cust]) { const x = await place(c); await rpc(seller, 'accept_order', { o: x, p_minutes: 60 }); many.push(x); } for (const x of many.slice(0, 3)) await rpc(rider, 'answer_offer', { o: x, p_yes: true }); await fails('a fourth order at once', rpc(rider, 'answer_offer', { o: many[3], p_yes: true }), /শেষ করুন/); ok('three orders at once'); for (const x of many) await rpc(seller, 'reject_order', { o: x, p_reason: 'টেস্ট শেষ' });
// ===== 1.3: payment and chat =====
const pay = (k, o = {}) => seller.from('shop_pay').upsert({ shop_id: S, kind: k, phone: '01900000044', ...o }); await pay('bkash'); await pay('qr', { phone: null, qr: 'https://example.com/qr.jpg' });
assert.ok((await pay('nagad', { phone: '123' })).error); ok('a bad payment number is refused'); assert.deepEqual(await rpc(pub, 'shop_pay_kinds', { p_shop: S }), ['bkash', 'qr']); assert.equal((await cust.from('shop_pay').select()).data.length, 0); ok('customers see the kinds, not the numbers');
await fails('nobody writes for another shop', cust.from('shop_pay').insert({ shop_id: S, kind: 'rocket', phone: '01900000044' }));
const sendPay = (c, o, trx, x = {}) => rpc(c, 'submit_payment', { o, p_method: 'bkash', p_sender: '01900000010', p_trx: trx, ...x });
const p1 = await place(c1); assert.deepEqual((await O(c1, p1)).pay, []); await fails('no payment before the shop accepts', sendPay(c1, p1, 'AAA111BBB'), /এখন টাকা/); await rpc(seller, 'accept_order', { o: p1, p_minutes: 60, p_fare: 30 }); assert.deepEqual((await O(c1, p1)).pay, []); await fails('no payment before the fare is settled', sendPay(c1, p1, 'AAA111BBB'), /ভাড়া/);
await rpc(c1, 'answer_fare', { o: p1, p_yes: true }); assert.equal((await O(c1, p1)).pay.length, 2); ok('numbers and QR come once the fare is settled'); await fails('stranger cannot pay', sendPay(other, p1, 'AAA111BBB'), /পাওয়া/);
assert.equal(await sendPay(c1, p1, 'aaa 111 bbb'), true); await fails('one payment per order', sendPay(c1, p1, 'CCC111BBB'), /আগেই/); await fails('no bargaining after paying', rpc(c1, 'propose_fare', { o: p1, p_amount: 10 }), /টাকা দেওয়ার পর/); await fails('customer cannot approve', rpc(c1, 'decide_payment', { p_id: (await O(c1, p1)).payment.id, p_ok: true }));
await fails('customer cannot write payments', c1.from('payments').update({ status: 'approved' }).eq('order_id', p1)); await rpc(rider, 'answer_offer', { o: p1, p_yes: true }); assert.deepEqual((await O(rider, p1)).payment, { status: 'pending' }); ok('rider sees only paid or not');
await rpc(seller, 'decide_payment', { p_id: (await O(seller, p1)).payment.id, p_ok: true }); assert.ok((await O(rider, p1)).paid_at); await fails('decided once', rpc(seller, 'decide_payment', { p_id: (await O(seller, p1)).payment.id, p_ok: false }), /আগেই/);
await rpc(seller, 'mark_ready', { o: p1 }); await rpc(seller, 'tick_handover', { o: p1 }); assert.equal(await rpc(rider, 'complete_delivery', { o: p1, p_code: (await O(c1, p1)).code }), true); let d1 = await O(seller, p1); assert.ok(d1.collected === 'online' && d1.cash_settled_at && d1.fare_given); ok('paid before: rider takes no money, account closed');
const p2 = await place(cust); await rpc(seller, 'accept_order', { o: p2, p_minutes: 60 }); assert.equal(await sendPay(cust, p2, 'AAA111BBB'), false); assert.equal((await admin.from('notifications').select().eq('title', 'একই TrxID দুইবার')).data.length, 1); ok('used TrxID is blocked and the admin hears of it'); assert.equal(await sendPay(cust, p2, 'TESTTRX99'), false); ok('a wallet TrxID cannot pay an order');
assert.equal(await sendPay(cust, p2, 'DDD111BBB'), true); await rpc(seller, 'decide_payment', { p_id: (await O(seller, p2)).payment.id, p_ok: false, p_reason: 'টাকা আসেনি' }); assert.equal(await sendPay(cust, p2, 'DDD111BBB'), true); await rpc(seller, 'decide_payment', { p_id: (await O(seller, p2)).payment.id, p_ok: true }); ok('refused, sent again, approved');
await rpc(seller, 'reject_order', { o: p2, p_reason: 'পণ্য শেষ' }); assert.equal((await O(cust, p2)).refund_due, true); await fails('customer cannot tick the refund', rpc(cust, 'mark_refunded', { o: p2 })); await rpc(seller, 'mark_refunded', { o: p2 }); assert.ok((await O(cust, p2)).refunded_at); await fails('refund once', rpc(seller, 'mark_refunded', { o: p2 }), /কিছু নেই/); ok('a paid order that fails has to be refunded');
const p3 = await place(cust); await rpc(seller, 'accept_order', { o: p3, p_minutes: 60 }); await rpc(rider, 'answer_offer', { o: p3, p_yes: true }); await rpc(seller, 'mark_ready', { o: p3 }); await rpc(seller, 'tick_handover', { o: p3 }); assert.equal((await O(rider, p3)).pay.length, 2); await sendPay(cust, p3, 'EEE111BBB', { p_method: 'qr' }); const k3 = (await O(cust, p3)).code;
await fails('cash and a waiting payment', rpc(rider, 'complete_delivery', { o: p3, p_code: k3 }), /অনলাইনে/); assert.equal(await rpc(rider, 'complete_delivery', { o: p3, p_code: k3, p_online: true }), true); d1 = await O(seller, p3); assert.ok(d1.collected === 'online' && !d1.cash_settled_at); await rpc(seller, 'decide_payment', { p_id: d1.payment.id, p_ok: true }); await rpc(seller, 'confirm_cash', { o: p3 }); ok('QR at the door: shop checks later and pays the fare');
// chat
const p4 = await place(cust); const say = (c, w, b, o = {}) => rpc(c, 'send_message', { o: p4, p_with: w, p_body: b, ...o }), chat = (c, w) => rpc(c, 'read_chat', { o: p4, p_with: w });
await say(cust, 'seller', 'চাল একটু চিকন দেবেন'); await say(cust, 'seller', 'আর ডিম বড়'); assert.equal((await O(seller, p4)).unread.customer, 2); assert.equal((await seller.from('notifications').select().eq('order_id', p4).eq('kind', 'chat')).data.length, 1); ok('two lines, one note'); await fails('no rider yet', say(cust, 'rider', 'কই'), /লেখা যাবে না/); await fails('stranger cannot write', say(other, 'seller', 'hi'), /পাওয়া/); await fails('not an empty line', say(cust, 'seller', '  '), /লিখুন/);
assert.equal((await cust.from('messages').select().eq('order_id', p4)).data[0].read_at, null); await rpc(seller, 'got_messages'); assert.ok((await cust.from('messages').select().eq('order_id', p4)).data[0].got_at); assert.equal((await chat(seller, 'customer')).length, 2); assert.ok((await cust.from('messages').select().eq('order_id', p4)).data.every((m) => m.read_at)); ok('sent, delivered, read');
await rpc(seller, 'accept_order', { o: p4, p_minutes: 60 }); await rpc(rider, 'answer_offer', { o: p4, p_yes: true }); await say(rider, 'customer', 'আসছি'); assert.equal((await chat(seller, 'customer')).length, 2); assert.equal((await rider.from('messages').select().eq('order_id', p4)).data.length, 1); assert.equal((await admin.from('messages').select()).data.length, 0); ok('each talk stays between two people'); await fails('nobody writes messages around the function', cust.from('messages').insert({ order_id: p4, from_id: C, to_id: S, body: 'x' }));
const img = new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' }), pic = `${p4}/${C}/a.jpg`; assert.equal((await cust.storage.from('chat').upload(pic, img)).error, null); assert.ok((await other.storage.from('chat').upload(`${p4}/${await uid(other)}/a.jpg`, img)).error); await say(cust, 'seller', '', { p_image: pic }); assert.ok((await seller.storage.from('chat').createSignedUrl(pic, 60)).data); assert.ok((await rider.storage.from('chat').createSignedUrl(pic, 60)).error); assert.ok((await other.storage.from('chat').createSignedUrl(pic, 60)).error); await fails('a picture of somebody else', say(cust, 'seller', '', { p_image: `${p4}/${S}/a.jpg` }), /ছবি/); ok('chat pictures only for the two people');
await rpc(seller, 'reject_order', { o: p4, p_reason: 'টেস্ট শেষ' });
// ===== 2.0: admin app =====
const dir = (role, p = {}, c = admin) => rpc(c, 'admin_directory', { p_role: role, p });
for (const c of [cust, seller, rider]) await fails('directory is for the admin', dir('customer', {}, c), /অনুমতি/); await fails('directory without login', dir('customer', {}, pub)); await fails('map is for the admin', rpc(seller, 'admin_map'), /অনুমতি/); await fails('publishing is for the admin', rpc(seller, 'admin_publish', { p_app: 'main', p_code: 9, p_version: '9', p_notes: '', p_url: 'https://x', p_required: true }), /অনুমতি/);
const all = (await admin.from('orders').select()).data, real = all.filter((o) => o.status === 'delivered' && ((o.collected ?? 'cash') === 'cash' || o.paid_at || o.cash_settled_at)), sum = (l, f) => l.reduce((a, o) => a + f(o), 0);
const ds = await dir('seller', { sort: 'money' }), dr = await dir('rider'), dc = await dir('customer'); const mine = ds.rows.find((r) => r.id === S);
assert.equal(mine.money, sum(real.filter((o) => o.shop_id === S), (o) => o.items_total)); assert.equal(mine.nid, '1234567890'); assert.equal(dr.money, sum(real, (o) => o.fare)); assert.equal(dc.money, sum(real, (o) => o.items_total + o.fare)); assert.equal(mine.done + mine.failed, all.filter((o) => o.shop_id === S && o.closed_at).length); ok('directory sums match the orders one by one');
assert.ok(all.some((o) => o.status === 'cancelled') && real.length < all.length); assert.equal(ds.rows[0].id, S); assert.deepEqual((await dir('seller', { q: 'সিএন্ডবি স্ট' })).rows.map((r) => r.id), [S2]); assert.equal((await dir('customer', { q: '01900000010' })).total, 1); assert.equal((await dir('customer', { status: 'banned' })).total, 0); assert.equal((await dir('rider', { area: B })).rows.every((r) => r.bazars.includes('বেড়া বাজার')), true); assert.equal((await dir('customer', { to: '2020-01-01' })).total, 0); const pg = await dir('customer', { limit: 1, offset: 1, sort: 'name', desc: false }); assert.ok(pg.rows.length === 1 && pg.total > 1); await dir('customer', { sort: "name; drop table orders" }); ok('search, filter, sort, pages');
const mp = await rpc(admin, 'admin_map'); assert.ok(mp.shops.length && mp.riders.length && Array.isArray(mp.orders)); ok('live map');
const pub2 = (c, code, x = {}) => rpc(c, 'admin_publish', { p_app: 'main', p_code: code, p_version: '2.0.0', p_notes: 'নতুন', p_url: 'https://example.com/a.apk', p_required: false, ...x }); await pub2(admin, 9); await fails('no older version on top', pub2(admin, 8), /নতুন/); await fails('no plain http', pub2(admin, 10, { p_url: 'http://x' }), /https/); assert.equal((await pub.from('app_releases').select()).data[0].code, 9); assert.equal((await pub.from('app_settings').select().single()).data.apk_version, 9); await fails('nobody writes releases directly', cust.from('app_releases').insert({ app: 'main', code: 99, version: 'x', url: 'https://x' })); await rpc(admin, 'admin_unpublish', { p_app: 'main', p_code: 9 }); assert.equal((await pub.from('app_settings').select().single()).data.apk_url, ''); ok('new versions, also for old apps');
assert.ok((await cust.storage.from('releases').upload('x.apk', new Blob(['x']))).error); assert.equal((await admin.storage.from('releases').upload('main-9.apk', new Blob(['x'], { type: 'application/vnd.android.package-archive' }))).error, null); ok('only the admin uploads an APK');
for (let i = 0; i < 7; i++) await call(mk(), { action: 'login', phone: '01900000003', pin: '999888' });
await fails('lock after wrong PINs', call(mk(), { action: 'login', phone: '01900000003', pin: PIN }), /১৫ মিনিট/);
console.log(JSON.stringify(await rpc(admin, 'admin_stats')));
console.log('ALL PASSED');
