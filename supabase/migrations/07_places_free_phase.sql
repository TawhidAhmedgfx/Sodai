-- 1.1: every village, para and bazar of the upazila, who is near which bazar, and the free phase switch.
-- "areas" stays the one table of places, so nothing that points to it changes.
alter table public.areas
  add column name_en text not null default '',
  add column aliases text[] not null default '{}',
  add column kind text not null default 'village' check (kind in ('bazar','village','para','landmark')),
  add column union_name text not null default '',
  add column ward text not null default '',
  add column thana text not null default '',
  add column post_code text not null default '',
  add column note text not null default '',
  add column verified boolean not null default false;
alter table public.areas alter column fare drop not null, alter column fare drop default; -- null = not decided yet
alter table public.areas drop constraint areas_name_key;
create unique index areas_name_union on public.areas (name, union_name);

create table public.area_bazars (
  area_id int references public.areas on delete cascade,
  bazar_id int references public.areas on delete cascade,
  rank int not null default 1 check (rank between 1 and 9), -- 1 = nearest
  primary key (area_id, bazar_id), check (area_id <> bazar_id)
);
alter table public.area_bazars enable row level security;
revoke all on public.area_bazars from anon, authenticated;
grant select on public.area_bazars to anon, authenticated;
grant all on public.area_bazars to service_role;
create policy everyone on public.area_bazars for select to anon, authenticated using (true);

-- Off: no commission is taken, no wallet limit stops a shop, and the apps hide the wallet
alter table public.app_settings add column wallet_enabled boolean not null default false;

-- The bazars of a place, nearest first. A bazar is its own bazar.
create function private.bazars_of(a int) returns int[] language sql stable security definer set search_path = '' as $$
  select array_agg(id order by r) from (
    select a id, 0 r from public.areas where id = a and kind = 'bazar'
    union all select bazar_id, rank from public.area_bazars where area_id = a) x $$;

-- A rider covers an order when he works in the shop's bazar, or picked the customer's place
create function private.rider_covers(p_rider uuid, p_shop_area int, p_order_area int) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rider_areas ra where ra.rider_id = p_rider
    and (ra.area_id in (p_order_area, p_shop_area) or ra.area_id = any(coalesce(private.bazars_of(p_shop_area), '{}')))) $$;
revoke all on function private.bazars_of(int), private.rider_covers(uuid, int, int) from public, anon, authenticated;

create or replace function private.free_riders(o bigint) returns table (id uuid, name text, photo text, vehicle text, km float8, lat float8, lng float8)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.photo, r.vehicle, private.km(s.lat, s.lng, r.lat, r.lng), r.lat, r.lng
  from public.orders ord join public.shops s on s.id = ord.shop_id
    join public.riders r on r.is_online and r.seen_at > now() - interval '15 minutes' join public.profiles p on p.id = r.id
  where ord.id = o and p.status = 'active' and private.rider_covers(r.id, s.area_id, ord.area_id)
    and (select count(*) from public.orders x where x.rider_id = r.id and x.status in ('assigned','picked')) < 2
  order by 5 nulls last, p.name limit 50
$$;

-- Small changes inside existing functions. Each one stops the migration if the text is not found.
create function private.patch(f regprocedure, a text, b text) returns void language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(f); begin
  if position(a in d) = 0 then raise exception 'patch: not found in %: %', f, a; end if;
  execute replace(d, a, b);
end $$;
select private.patch('public.rider_offers()',
  $a$exists (select 1 from public.rider_areas ra where ra.rider_id = me.id and ra.area_id = o.area_id)$a$, $b$private.rider_covers(me.id, s.area_id, o.area_id)$b$);
select private.patch('public.answer_offer(bigint,boolean)',
  $a$not exists (select 1 from public.rider_areas where rider_id = me.id and area_id = r.area_id)$a$, $b$not private.rider_covers(me.id, (select area_id from public.shops where id = r.shop_id), r.area_id)$b$);
select private.patch('public.place_order(uuid,jsonb,int,text,float8,float8,text,int)', 'if coalesce(bal, 0) <= c.wallet_floor then', 'if c.wallet_enabled and coalesce(bal, 0) <= c.wallet_floor then');
select private.patch('public.place_order(uuid,jsonb,int,text,float8,float8,text,int)', 'f, coalesce(fee, 0), now()', 'f, case when c.wallet_enabled then coalesce(fee, 0) else 0 end, now()');
select private.patch('public.place_order(uuid,jsonb,int,text,float8,float8,text,int)', 'if p_expect is not null and', $b$if f is null then raise exception 'এই জায়গার ভাড়া এখনো ঠিক হয়নি। ম্যাপে বাড়ির জায়গা দেখিয়ে দিন'; end if;
  if p_expect is not null and$b$);
select private.patch('public.request_topup(int,text)', $a$if t !~$a$, $b$if not (select wallet_enabled from public.app_settings) then raise exception 'এখন সব ফ্রি, টাকা যোগ করতে হবে না'; end if;
  if t !~$b$);

create or replace function private.finish_order(r public.orders) returns void language plpgsql security definer set search_path = '' as $$
declare bal int; fee int := case when (select wallet_enabled from public.app_settings) then r.commission else 0 end; begin
  update public.orders set status = 'delivered', delivered_at = now(), closed_at = now(), commission = fee where id = r.id;
  if fee > 0 then
    insert into public.wallet_tx (shop_id, amount, kind, order_id) values (r.shop_id, -fee, 'commission', r.id);
    update public.wallets set balance = balance - fee where shop_id = r.shop_id returning balance into bal;
    if bal <= 0 then perform private.notify(r.shop_id, 'ওয়ালেটে টাকা নেই', 'ব্যালেন্স ৳' || bal || '। অর্ডার চালু রাখতে টাকা যোগ করুন', 'wallet'); end if;
  end if;
  perform private.notify(r.customer_id, 'অর্ডার পৌঁছে গেছে', 'Sodai ব্যবহার করার জন্য ধন্যবাদ', 'order', r.id);
  perform private.notify(r.shop_id, 'ডেলিভারি শেষ #' || r.id, 'রাইডারের কাছে আপনার ৳' || r.items_total || ' আছে। হাতে পেলে টিক দিন', 'order', r.id);
end $$;

-- near = the customer's place: shops of the nearest bazar come first
drop function public.search_products(text, int, uuid, int, int);
create function public.search_products(q text default '', cat int default null, shop uuid default null, lim int default 40, off int default 0, near int default null)
returns table (id bigint, shop_id uuid, name text, unit text, price int, photo text, in_stock boolean, category_id int, shop_name text, shop_open boolean, shop_area int)
language sql stable security definer set search_path = '' as $$
  with n as (select private.norm(q) as v, coalesce(private.bazars_of(near), '{}') as b)
  select p.id, p.shop_id, p.name, p.unit, p.price, p.photo, p.in_stock, p.category_id, s.name, s.is_open, s.area_id
  from n cross join public.products p join public.shops s on s.id = p.shop_id join public.profiles o on o.id = s.id
  where p.status = 'active' and o.status = 'active'
    and (cat is null or p.category_id = cat) and (shop is null or p.shop_id = shop)
    and (n.v = '' or not exists (select 1 from unnest(string_to_array(n.v, ' ')) t where position(t in p.search_text) = 0)
      or (length(n.v) >= 4 and extensions.word_similarity(n.v, p.search_text) > 0.55))
  order by s.is_open desc, p.in_stock desc, coalesce((select min(array_position(n.b, z)) from unnest(private.bazars_of(s.area_id)) z), 99),
    (n.v <> '' and position(n.v in private.norm(p.name)) = 1) desc, p.price, p.id
  limit least(greatest(lim, 1), 100) offset greatest(off, 0)
$$;
revoke all on function public.search_products(text, int, uuid, int, int, int) from public;
grant execute on function public.search_products(text, int, uuid, int, int, int) to anon, authenticated;

-- ===== Admin: the list of places =====
create function public.admin_save_place(p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); i int := (p->>'id')::int; nm text := trim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g')); b int; k int := 0; begin
  if length(nm) < 2 then raise exception 'নাম লিখুন'; end if;
  if coalesce(p->>'kind', '') not in ('bazar','village','para','landmark') then raise exception 'ধরন বাছুন'; end if;
  if (p->>'fare')::int not between 0 and 5000 then raise exception 'ভাড়া ঠিক নেই'; end if;
  if (p->>'lat' is null) <> (p->>'lng' is null) then raise exception 'ম্যাপের জায়গা ঠিক নেই'; end if;
  if p->>'kind' <> 'bazar' and i is not null and (exists (select 1 from public.area_bazars where bazar_id = i)) then raise exception 'কিছু গ্রাম এই বাজারের সাথে যুক্ত, তাই ধরন বদলানো যাবে না'; end if;
  if i is null then insert into public.areas (name, union_name, kind) values (nm, trim(coalesce(p->>'union_name', '')), p->>'kind') returning id into i; end if;
  update public.areas set name = nm, name_en = trim(coalesce(p->>'name_en', '')), kind = p->>'kind', union_name = trim(coalesce(p->>'union_name', '')), ward = trim(coalesce(p->>'ward', '')),
    note = left(trim(coalesce(p->>'note', '')), 300), fare = (p->>'fare')::int, lat = (p->>'lat')::float8, lng = (p->>'lng')::float8,
    verified = coalesce((p->>'verified')::boolean, false), active = coalesce((p->>'active')::boolean, true),
    aliases = coalesce((select array_agg(distinct trim(x)) from jsonb_array_elements_text(p->'aliases') x where trim(x) <> ''), '{}') where id = i;
  if not found then raise exception 'জায়গাটি পাওয়া যায়নি'; end if;
  delete from public.area_bazars where area_id = i;
  for b in select x::int from jsonb_array_elements_text(coalesce(p->'bazars', '[]')) with ordinality t(x, n) order by n loop
    if b = i then continue; end if;
    if not exists (select 1 from public.areas where id = b and kind = 'bazar') then raise exception 'বাজার ঠিক নেই'; end if;
    k := k + 1; insert into public.area_bazars values (i, b, k) on conflict do nothing;
  end loop;
  perform private.log(null, 'place', nm);
  return i;
exception when unique_violation then raise exception 'এই নামে একই ইউনিয়নে একটি জায়গা আছে। চাইলে দুটো এক করে দিন';
end $$;

-- Two entries are the same place: everything moves to p_to, the old name stays findable
create function public.admin_merge_places(p_from int, p_to int) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); f public.areas; t public.areas; begin
  select * into f from public.areas where id = p_from for update; select * into t from public.areas where id = p_to for update;
  if f.id is null or t.id is null or p_from = p_to then raise exception 'দুটি আলাদা জায়গা বাছুন'; end if;
  if f.kind = 'bazar' and t.kind <> 'bazar' and exists (select 1 from public.area_bazars where bazar_id = p_from) then raise exception 'বাজারকে শুধু আরেকটি বাজারের সাথে এক করা যায়'; end if;
  update public.profiles set area_id = p_to where area_id = p_from;
  update public.shops set area_id = p_to where area_id = p_from;
  update public.orders set area_id = p_to where area_id = p_from;
  insert into public.rider_areas select rider_id, p_to from public.rider_areas where area_id = p_from on conflict do nothing;
  insert into public.area_bazars select area_id, p_to, rank from public.area_bazars where bazar_id = p_from and area_id <> p_to on conflict do nothing;
  if t.kind <> 'bazar' and not exists (select 1 from public.area_bazars where area_id = p_to) then
    insert into public.area_bazars select p_to, bazar_id, rank from public.area_bazars where area_id = p_from and bazar_id <> p_to; end if;
  update public.areas set aliases = (select array_agg(distinct x) from unnest(t.aliases || f.aliases || array[f.name, f.name_en]) x where x <> '' and x not in (t.name, t.name_en)),
    fare = coalesce(t.fare, f.fare), lat = coalesce(t.lat, f.lat), lng = case when t.lat is null then f.lng else t.lng end where id = p_to;
  delete from public.areas where id = p_from;
  perform private.log(null, 'place_merge', f.name || ' > ' || t.name);
end $$;
revoke all on function public.admin_save_place(jsonb), public.admin_merge_places(int, int) from public, anon;
grant execute on function public.admin_save_place(jsonb), public.admin_merge_places(int, int) to authenticated;
-- Places are now only changed through the two functions above
drop policy admin_insert on public.areas; drop policy admin_update on public.areas;
revoke insert, update on public.areas from authenticated;
