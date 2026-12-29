-- 1.2: riders see every open order and can take one while it is being packed; fare rules; bargaining.
-- An early match is status 'accepted' with a rider_id. When packing is done it becomes 'assigned', so older apps keep working.
alter table public.orders
  add column fare_auto int,                 -- what the rules said at checkout
  add column fare_ask int, add column fare_by text check (fare_by in ('seller','customer')), add column fare_until timestamptz,
  add column fare_reason text, add column fare_rider_ok boolean not null default false,
  add column arrived_at timestamptz;
alter table public.app_settings
  add column evening_from int not null default 18 check (evening_from between 0 and 23),
  add column evening_to int not null default 5 check (evening_to between 0 and 23),
  add column evening_add int not null default 5 check (evening_add between 0 and 500),
  add column fare_tiers jsonb not null default '[{"name":"১০ কেজির বেশি","add":10},{"name":"২৫ কেজির বেশি","add":20}]',
  add column rider_max int not null default 3 check (rider_max between 1 and 5);
create table private.fare_offers (id bigint generated always as identity primary key, order_id bigint not null references public.orders on delete cascade, side text not null, amount int not null, at timestamptz not null default now());
create index on private.fare_offers (order_id);
alter table private.fare_offers enable row level security;

-- ===== Fare =====
create function private.is_evening() returns boolean language sql stable security definer set search_path = '' as $$
  select case when evening_from = evening_to then false when evening_from > evening_to then h >= evening_from or h < evening_to else h >= evening_from and h < evening_to end
  from public.app_settings, (select extract(hour from now() at time zone 'Asia/Dhaka')::int h) t $$;
create or replace function public.quote_fare(p_shop uuid, p_area int, p_lat float8 default null, p_lng float8 default null) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_lat is not null and p_lng is not null and s.lat is not null and s.lng is not null
    -- 1.3: a road is longer than the straight line. Rounded up to 5 taka.
    then greatest(c.fare_min, (ceil((c.fare_base + c.fare_per_km * 1.3 * private.km(s.lat, s.lng, p_lat, p_lng)) / 5.0) * 5)::int)
    else a.fare end + case when private.is_evening() then c.evening_add else 0 end
  from public.shops s, public.areas a, public.app_settings c where s.id = p_shop and a.id = p_area
$$;
select private.patch('public.place_order(uuid,jsonb,int,text,float8,float8,text,int)', 'items_total, fare, commission, accept_by)', 'items_total, fare_auto, fare, commission, accept_by)');
select private.patch('public.place_order(uuid,jsonb,int,text,float8,float8,text,int)', 'total, f, case', 'total, f, f, case');

-- Each side may name a price twice. The other side has two minutes. Until it is settled nobody can take or hand over the order.
create function private.ask_fare(r public.orders, side text, amount int, reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if r.closed_at is not null or r.status not in ('accepted','ready','assigned') then raise exception 'এখন আর ভাড়া বদলানো যাবে না'; end if;
  if amount is null or amount not between 5 and 5000 then raise exception 'ভাড়া ৫ থেকে ৫০০০ টাকার মধ্যে লিখুন'; end if;
  if r.fare_by = side then raise exception 'আগের প্রস্তাবের উত্তরের অপেক্ষা করুন'; end if;
  if r.fare_by is null and amount = r.fare then raise exception 'ভাড়া তো এটাই আছে'; end if;
  if r.fare_by is not null and r.fare_until < now() then raise exception 'দর করার সময় শেষ। এই দামে রাজি হন, না হলে বাতিল করুন'; end if;
  if (select count(*) from private.fare_offers f where f.order_id = r.id and f.side = ask_fare.side) >= 2 then raise exception 'আপনি দুইবার দাম বলেছেন। এখন রাজি হন, না হলে বাতিল করুন'; end if;
  if side = 'seller' and r.rider_id is not null and amount < r.fare then raise exception 'রাইডার ঠিক হওয়ার পর ভাড়া কমানো যায় না'; end if;
  insert into private.fare_offers (order_id, side, amount) values (r.id, side, amount);
  update public.orders set fare_ask = amount, fare_by = side, fare_until = now() + interval '2 minutes', fare_reason = nullif(left(trim(coalesce(reason, '')), 100), ''), fare_rider_ok = false where id = r.id;
  if side = 'seller' then
    perform private.notify(r.customer_id, 'ভাড়া ৳' || amount || ' চাইছে', r.shop_name || coalesce(': ' || nullif(left(trim(reason), 100), ''), '') || '। রাজি হন বা নিজের দাম বলুন', 'fare', r.id);
  else
    perform private.notify(r.shop_id, 'কাস্টমার ভাড়া ৳' || amount || ' বলেছে', 'অর্ডার #' || r.id || '। এখন আছে ৳' || r.fare, 'fare', r.id);
    if r.rider_id is not null then perform private.notify(r.rider_id, 'কাস্টমার ভাড়া ৳' || amount || ' বলেছে', 'এই ভাড়ায় রাজি থাকলে জানান', 'fare', r.id); end if;
  end if;
end $$;
create function public.propose_fare(o bigint, p_amount int, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller', 'customer'); begin
  perform private.ask_fare(r, case when auth.uid() = r.shop_id then 'seller' else 'customer' end, p_amount, p_reason);
end $$;
create function private.close_fare(o bigint) returns void language sql security definer set search_path = '' as
$$ update public.orders set fare_ask = null, fare_by = null, fare_until = null, fare_reason = null, fare_rider_ok = false where id = o $$;

create function public.answer_fare(o bigint, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller', 'customer', 'rider'); u uuid := auth.uid(); begin
  if r.fare_by is null or r.closed_at is not null then raise exception 'ভাড়ার কোনো প্রস্তাব নেই'; end if;
  if u = r.rider_id then
    if r.fare_by <> 'customer' or not coalesce(p_yes, false) then raise exception 'দোকানের উত্তরের অপেক্ষা করুন'; end if;
    update public.orders set fare_rider_ok = true where id = o;
    perform private.notify(r.shop_id, 'রাইডার ৳' || r.fare_ask || ' ভাড়ায় রাজি', 'আপনি রাজি হলেই ঠিক হয়ে যাবে', 'fare', o);
    return;
  end if;
  if (u = r.shop_id) = (r.fare_by = 'seller') then
    -- the one who asked takes the question back: the old fare stays
    if coalesce(p_yes, false) then raise exception 'অন্যজনের উত্তরের অপেক্ষা করুন'; end if;
    perform private.close_fare(o);
    perform private.notify(case when u = r.shop_id then r.customer_id else r.shop_id end, 'ভাড়া আগের মতোই ৳' || r.fare, 'অর্ডার #' || o, 'fare', o);
  elsif coalesce(p_yes, false) then
    if r.rider_id is not null and r.fare_ask < r.fare and not r.fare_rider_ok then raise exception 'রাইডার এই ভাড়ায় রাজি হলে তারপর ঠিক হবে'; end if;
    update public.orders set fare = r.fare_ask where id = o; perform private.close_fare(o);
    perform private.notify(x, 'ভাড়া ঠিক হয়েছে ৳' || r.fare_ask, 'অর্ডার #' || o, 'fare', o) from unnest(array[r.shop_id, r.customer_id, r.rider_id]) x where x is not null and x <> u;
  elsif u = r.shop_id then
    perform private.close_fare(o);
    perform private.notify(r.customer_id, 'দোকান ভাড়া কমাতে পারছে না', 'ভাড়া আগের মতোই ৳' || r.fare, 'fare', o);
  else
    -- no deal: free for the customer, even when the goods are already packed
    update public.orders set status = 'cancelled', closed_at = now(), close_reason = 'ভাড়ায় মিল হয়নি' where id = o; perform private.close_fare(o);
    perform private.notify(x, 'অর্ডার বাতিল #' || o, 'ভাড়ায় মিল হয়নি', 'order', o) from unnest(array[r.shop_id, r.rider_id]) x where x is not null;
  end if;
end $$;

-- ===== Accepting, packing =====
drop function public.accept_order(bigint, int);
create function public.accept_order(o bigint, p_minutes int default null, p_fare int default null, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); m int; begin
  if r.status <> 'placed' then raise exception 'এই অর্ডার আর গ্রহণ করা যাবে না'; end if;
  if r.accept_by < now() then raise exception 'গ্রহণ করার সময় শেষ হয়ে গেছে'; end if;
  m := least(greatest(coalesce(p_minutes, (select delivery_minutes from public.app_settings)), 10), 600);
  update public.orders set status = 'accepted', accepted_at = now(), deliver_by = now() + make_interval(mins => m) where id = o returning * into r;
  perform private.notify(r.customer_id, 'অর্ডার গ্রহণ হয়েছে', r.shop_name || ' আপনার অর্ডার গোছাচ্ছে। ' || m || ' মিনিটের মধ্যে পৌঁছাবে', 'order', o);
  if p_fare is not null and p_fare <> r.fare then perform private.ask_fare(r, 'seller', p_fare, p_reason); end if;
  perform private.notify(f.id, 'নতুন কাজ আছে', r.shop_name || ' থেকে ' || r.area_name || '। ভাড়া ৳' || r.fare, 'queue', o) from private.free_riders(o) f;
end $$;
create or replace function public.mark_ready(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); begin
  if r.status <> 'accepted' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  update public.orders set status = case when r.rider_id is null then 'ready' else 'assigned' end, ready_at = now() where id = o;
  perform private.notify(r.customer_id, 'অর্ডার রেডি', case when r.rider_id is null then 'প্যাকিং শেষ। এখন রাইডার খোঁজা হচ্ছে' else 'প্যাকিং শেষ। রাইডার নিয়ে আসবে' end, 'order', o);
  if r.rider_id is not null then perform private.notify(r.rider_id, 'পণ্য রেডি #' || o, r.shop_name || ' প্যাকিং শেষ করেছে', 'order', o); end if;
end $$;

-- ===== One lock for the queue and the call =====
create or replace function private.free_riders(o bigint) returns table (id uuid, name text, photo text, vehicle text, km float8, lat float8, lng float8)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.photo, r.vehicle, private.km(s.lat, s.lng, r.lat, r.lng), r.lat, r.lng
  from public.orders ord join public.shops s on s.id = ord.shop_id
    join public.riders r on r.is_online and r.seen_at > now() - interval '15 minutes' join public.profiles p on p.id = r.id
  where ord.id = o and p.status = 'active' and private.rider_covers(r.id, s.area_id, ord.area_id)
    and (select count(*) from public.orders x where x.rider_id = r.id and x.closed_at is null) < (select rider_max from public.app_settings)
  order by 5 nulls last, p.name limit 50
$$;
-- A call to one person keeps the order for him for two minutes
create function private.kept_for(r public.orders) returns uuid language sql stable set search_path = '' as
$$ select case when r.call_rider is not null and r.called_at > now() - interval '2 minutes' then r.call_rider end $$;

create or replace function public.call_riders(o bigint, p_rider uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); ids uuid[]; begin
  if r.status not in ('accepted','ready') or r.rider_id is not null then raise exception 'এখন রাইডার ডাকার ধাপ না'; end if;
  if r.fare_by is not null then raise exception 'আগে ভাড়া ঠিক হোক'; end if;
  select coalesce(array_agg(f.id), '{}') into ids from private.free_riders(o) f where p_rider is null or f.id = p_rider;
  if p_rider is not null and cardinality(ids) = 0 then raise exception 'এই রাইডার এখন ফ্রি নেই'; end if;
  update public.orders set call_rider = p_rider, called_at = now(), call_notified = false where id = o;
  delete from private.offer_declines where order_id = o;
  perform private.notify(x, 'ডেলিভারির ডাক #' || o, r.shop_name || ' থেকে ' || r.area_name || '। ভাড়া ৳' || r.fare, 'offer', o) from unnest(ids) x;
  return cardinality(ids);
end $$;

-- Everything a rider may take, and what somebody else just took (until it leaves the shop)
create function public.rider_queue() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me('rider'); begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'shop_name', o.shop_name, 'shop_photo', s.photo, 'shop_area', a.name, 'shop_address', s.address, 'shop_lat', s.lat, 'shop_lng', s.lng,
      'area_name', o.area_name, 'address', case when o.rider_id is null then o.address end, 'fare', o.fare, 'fare_open', o.fare_by is not null, 'items_total', o.items_total, 'km', private.km(s.lat, s.lng, r.lat, r.lng),
      'trip_km', private.km(s.lat, s.lng, o.lat, o.lng), 'since', o.accepted_at, 'called', o.called_at is not null and o.rider_id is null, 'direct', private.kept_for(o) is not null, 'deliver_by', o.deliver_by,
      'packed', o.status <> 'accepted', 'taken', o.rider_id is not null,
      'items', (select jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', i.qty) order by i.id) from public.order_items i where i.order_id = o.id)) order by o.rider_id is not null, o.accepted_at desc)
    from public.orders o join public.shops s on s.id = o.shop_id join public.areas a on a.id = s.area_id join public.riders r on r.id = me.id
    where o.status in ('accepted','ready','assigned') and r.is_online and o.rider_id is distinct from me.id and coalesce(private.kept_for(o), me.id) = me.id
      and private.rider_covers(me.id, s.area_id, o.area_id)
      and not exists (select 1 from private.offer_declines d where d.order_id = o.id and d.rider_id = me.id)
      and (o.rider_id is null or o.assigned_at > now() - interval '30 minutes')), '[]');
end $$;

create or replace function public.answer_offer(o bigint, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('rider'); r public.orders; begin
  select * into r from public.orders where id = o for update; -- the first rider to get this lock wins
  if r.id is not null and r.rider_id is not null and r.rider_id <> me.id then raise exception 'এই অর্ডার আরেকজন রাইডার নিয়ে নিয়েছে'; end if;
  if r.id is null or r.status not in ('accepted','ready') or r.rider_id is not null or coalesce(private.kept_for(r), me.id) <> me.id
    or not private.rider_covers(me.id, (select area_id from public.shops where id = r.shop_id), r.area_id) then
    raise exception 'এই ডাক আর খালি নেই'; end if;
  if not coalesce(p_yes, false) then
    insert into private.offer_declines values (o, me.id) on conflict do nothing;
    if r.call_rider = me.id then
      update public.orders set call_rider = null, called_at = null where id = o;
      perform private.notify(r.shop_id, 'রাইডার আসতে পারবে না', me.name || ' না করেছে। অন্য রাইডার ডাকুন', 'order', o);
    end if;
    return;
  end if;
  if r.fare_by is not null then raise exception 'ভাড়া এখনো ঠিক হচ্ছে। একটু পরে আবার দেখুন'; end if;
  perform pg_advisory_xact_lock(hashtext(me.id::text));
  if (select count(*) from public.orders x where x.rider_id = me.id and x.closed_at is null) >= (select rider_max from public.app_settings) then
    raise exception 'আগে হাতের ডেলিভারি শেষ করুন'; end if;
  if exists (select 1 from public.orders x where x.rider_id = me.id and x.closed_at is null and x.deliver_by < now() + interval '10 minutes') then
    raise exception 'হাতের একটি অর্ডারের সময় প্রায় শেষ। আগে সেটা পৌঁছে দিন'; end if;
  update public.orders set status = case when r.status = 'ready' then 'assigned' else 'accepted' end, rider_id = me.id, assigned_at = now(), arrived_at = null, seller_tick = null, rider_tick = null where id = o;
  perform private.notify(r.shop_id, 'রাইডার ঠিক হয়েছে', me.name || ' (' || me.phone || ') অর্ডার #' || o || ' নিতে আসছে', 'order', o);
  perform private.notify(r.customer_id, 'রাইডার ঠিক হয়েছে', me.name || ' আপনার অর্ডার নিয়ে আসবে', 'order', o);
end $$;

create or replace function public.release_order(o bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'rider', 'seller'); begin
  if r.rider_id is null or r.status not in ('accepted','assigned') then raise exception 'এখন আর রাইডার বদলানো যাবে না'; end if;
  update public.orders set status = case when r.status = 'accepted' then 'accepted' else 'ready' end, rider_id = null, call_rider = null, called_at = null, assigned_at = null, arrived_at = null, seller_tick = null, rider_tick = null where id = o;
  insert into private.offer_declines values (o, r.rider_id) on conflict do nothing;
  perform private.notify(case when auth.uid() = r.rider_id then r.shop_id else r.rider_id end, 'রাইডার বদল #' || o, coalesce(nullif(left(trim(p_reason), 200), ''), 'অন্য রাইডার ডাকা হবে'), 'order', o);
end $$;

-- The rider says he has arrived. The shop's one tap hands the goods over.
create or replace function public.tick_handover(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller', 'rider'); begin
  if r.rider_id is null or r.status not in ('accepted','assigned') then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  if auth.uid() = r.rider_id then
    if r.arrived_at is null then
      update public.orders set arrived_at = now(), rider_tick = now() where id = o;
      perform private.notify(r.shop_id, 'রাইডার দোকানে পৌঁছেছে', 'অর্ডার #' || o || ' এর পণ্য দিয়ে দিন', 'arrived', o);
    end if;
    return;
  end if;
  if r.fare_by is not null then raise exception 'আগে ভাড়া ঠিক হোক'; end if;
  update public.orders set status = 'picked', seller_tick = now(), ready_at = coalesce(ready_at, now()), arrived_at = coalesce(arrived_at, now()), picked_at = now() where id = o;
  perform private.notify(r.rider_id, 'পণ্য পেয়েছেন #' || o, 'এবার ' || r.area_name || ' এ পৌঁছে দিন', 'order', o);
  perform private.notify(r.customer_id, 'অর্ডার রাস্তায়', 'রাইডার পণ্য নিয়ে রওনা হয়েছে। হাতে পেয়ে ৪ সংখ্যার কোড দিন', 'order', o);
end $$;

select private.patch('public.get_order(bigint)', $a$'now', now(),$a$, $b$'now', now(), 'offers', coalesce((select jsonb_agg(jsonb_build_object('side', f.side, 'amount', f.amount, 'at', f.at) order by f.id) from private.fare_offers f where f.order_id = o), '[]'),$b$);
select private.patch('private.tick()', $a$where status = 'ready' and called_at$a$, $b$where status in ('accepted','ready') and rider_id is null and called_at$b$);
select private.patch('private.tick()', $a$  update public.riders set is_online = false$a$, $b$  -- ten minutes without an answer about the fare: a customer's wish is dropped, a shop's higher price ends the order
  for r in select * from public.orders where closed_at is null and fare_by is not null and fare_until < now() - interval '10 minutes' for update skip locked loop
    if r.fare_by = 'seller' then
      update public.orders set status = 'cancelled', closed_at = now(), close_reason = 'ভাড়া নিয়ে সাড়া পাওয়া যায়নি' where id = r.id;
      perform private.notify(u, 'অর্ডার বাতিল #' || r.id, 'ভাড়া নিয়ে সাড়া পাওয়া যায়নি', 'order', r.id) from unnest(array[r.customer_id, r.shop_id, r.rider_id]) u where u is not null;
    end if;
    perform private.close_fare(r.id);
  end loop;
  update public.riders set is_online = false$b$);

do $$ declare f text; begin
  foreach f in array array['public.propose_fare(bigint,int,text)','public.answer_fare(bigint,boolean)','public.accept_order(bigint,int,int,text)','public.rider_queue()'] loop
    execute 'revoke all on function '||f||' from public, anon'; execute 'grant execute on function '||f||' to authenticated'; end loop;
  foreach f in array array['private.is_evening()','private.ask_fare(public.orders,text,int,text)','private.close_fare(bigint)','private.kept_for(public.orders)'] loop
    execute 'revoke all on function '||f||' from public, anon, authenticated'; end loop;
end $$;
select private.patch('public.reject_order(bigint,text)', $a$'order', o);
end$a$, $b$'order', o);
  if r.rider_id is not null then perform private.notify(r.rider_id, 'অর্ডার বাতিল #' || o, 'দোকান: ' || w, 'order', o); end if;
end$b$);
