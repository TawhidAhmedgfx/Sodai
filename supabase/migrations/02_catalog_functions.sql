-- Text used for search: lower case, one Unicode form, no punctuation
create function private.norm(t text) returns text language sql immutable set search_path = '' as
$$ select trim(regexp_replace(lower(normalize(coalesce(t, ''), NFC)), '[[:space:],./()\-_|]+', ' ', 'g')) $$;

create function private.notify(u uuid, t text, b text, k text default 'info', o bigint default null) returns void
language sql security definer set search_path = '' as
$$ insert into public.notifications (user_id, title, body, kind, order_id) select u, t, b, k, o where u is not null $$;

create function private.notify_admins(t text, b text, k text default 'admin', o bigint default null) returns void
language plpgsql security definer set search_path = '' as
$$ begin perform private.notify(id, t, b, k, o) from public.profiles where role = 'admin' and status = 'active'; end $$;

-- Straight-line distance in km
create function private.km(a1 float8, o1 float8, a2 float8, o2 float8) returns float8 language sql immutable set search_path = '' as
$$ select 6371 * 2 * asin(least(1, sqrt(power(sin(radians(a2 - a1) / 2), 2) + cos(radians(a1)) * cos(radians(a2)) * power(sin(radians(o2 - o1) / 2), 2)))) $$;

-- The caller, if active and in one of the given roles
create function private.me(variadic roles text[]) returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'আগে লগইন করুন'; end if;
  if p.status = 'pending' then raise exception 'আপনার অ্যাকাউন্ট এখনো অনুমোদন হয়নি'; end if;
  if p.status <> 'active' then raise exception 'আপনার অ্যাকাউন্ট বন্ধ আছে। কারণ: %', coalesce(p.status_reason, '-'); end if;
  if not p.role = any(roles) then raise exception 'এই কাজের অনুমতি নেই'; end if;
  return p;
end $$;

create function private.product_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare txt text; bad text; begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and (new.name, new.category_id, new.keywords, new.photo) is not distinct from (old.name, old.category_id, old.keywords, old.photo) then
    return new;
  end if;
  new.name := trim(new.name);
  txt := private.norm(new.name || ' ' || new.keywords);
  select w into bad from public.app_settings s, unnest(s.banned_words) w, unnest(string_to_array(txt, ' ')) k
    where k = private.norm(w) or (length(private.norm(w)) >= 5 and k like private.norm(w) || '%') limit 1;
  if bad is not null then raise exception '"%" বিক্রি করা নিষেধ', bad; end if;
  select txt || ' ' || private.norm(c.name || ' ' || c.keywords) || ' ' || coalesce((
      select private.norm(string_agg(array_to_string(s.words, ' '), ' ')) from private.synonyms s
      where exists (select 1 from unnest(s.words) w where private.norm(w) = any(string_to_array(txt, ' ')))), ''),
    case when c.needs_review then 'pending' when tg_op = 'UPDATE' then old.status else 'active' end
    into new.search_text, new.status from public.categories c where c.id = new.category_id;
  if tg_op = 'UPDATE' and old.status = 'banned' then new.status := 'banned'; end if;
  return new;
end $$;
create trigger product_guard before insert or update on public.products for each row execute function private.product_guard();

-- Approved sellers and riders cannot quietly become somebody else
create function private.profile_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name and old.role in ('seller','rider') and old.status <> 'pending' and auth.uid() = old.id then
    raise exception 'নাম বদলাতে অ্যাডমিনকে জানান';
  end if;
  return new;
end $$;
create trigger profile_guard before update on public.profiles for each row execute function private.profile_guard();

create function public.search_products(q text default '', cat int default null, shop uuid default null, lim int default 40, off int default 0)
returns table (id bigint, shop_id uuid, name text, unit text, price int, photo text, in_stock boolean, category_id int, shop_name text, shop_open boolean, shop_area int)
language sql stable security definer set search_path = '' as $$
  with n as (select private.norm(q) as v)
  select p.id, p.shop_id, p.name, p.unit, p.price, p.photo, p.in_stock, p.category_id, s.name, s.is_open, s.area_id
  from n cross join public.products p join public.shops s on s.id = p.shop_id join public.profiles o on o.id = s.id
  where p.status = 'active' and o.status = 'active'
    and (cat is null or p.category_id = cat) and (shop is null or p.shop_id = shop)
    and (n.v = '' or not exists (select 1 from unnest(string_to_array(n.v, ' ')) t where position(t in p.search_text) = 0)
      or (length(n.v) >= 4 and extensions.word_similarity(n.v, p.search_text) > 0.55))
  order by s.is_open desc, p.in_stock desc, (n.v <> '' and position(n.v in private.norm(p.name)) = 1) desc, p.price, p.id
  limit least(greatest(lim, 1), 100) offset greatest(off, 0)
$$;

create function public.quote_fare(p_shop uuid, p_area int, p_lat float8 default null, p_lng float8 default null) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_lat is not null and p_lng is not null and s.lat is not null and s.lng is not null
    -- 1.3: a road is longer than the straight line. Rounded up to 5 taka.
    then greatest(c.fare_min, (ceil((c.fare_base + c.fare_per_km * 1.3 * private.km(s.lat, s.lng, p_lat, p_lng)) / 5.0) * 5)::int)
    else a.fare end
  from public.shops s, public.areas a, public.app_settings c where s.id = p_shop and a.id = p_area
$$;

create function public.set_online(p_on boolean, p_lat float8 default null, p_lng float8 default null) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('rider'); begin
  update public.riders set is_online = p_on, seen_at = now(), lat = coalesce(p_lat, lat), lng = coalesce(p_lng, lng) where id = me.id;
end $$;
create function public.set_rider_areas(p_areas int[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.riders where id = auth.uid()) then raise exception 'এই কাজের অনুমতি নেই'; end if;
  if coalesce(array_length(p_areas, 1), 0) = 0 then raise exception 'অন্তত একটি এলাকা বাছুন'; end if;
  delete from public.rider_areas where rider_id = auth.uid();
  insert into public.rider_areas select distinct auth.uid(), a.id from public.areas a where a.id = any(p_areas) and a.active;
end $$;

create function public.request_topup(p_amount int, p_trx text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('seller'); t text := upper(regexp_replace(coalesce(p_trx, ''), '\s', '', 'g')); begin
  if t !~ '^[A-Z0-9]{6,20}$' then raise exception 'TrxID ঠিক নেই'; end if;
  if p_amount is null or p_amount not between 10 and 50000 then raise exception 'টাকার পরিমাণ ১০ থেকে ৫০০০০ হবে'; end if;
  if (select count(*) from public.topups where shop_id = me.id and status = 'pending') >= 5 then raise exception 'আগের অনুরোধগুলো দেখা হচ্ছে'; end if;
  insert into public.topups (shop_id, amount, trx_id) values (me.id, p_amount, t);
  perform private.notify_admins('ওয়ালেটে টাকার অনুরোধ', me.name || ': ৳' || p_amount || ', TrxID ' || t);
exception when unique_violation then raise exception 'এই TrxID আগে দেওয়া হয়েছে';
end $$;

create function public.read_notifications() returns void language sql security definer set search_path = '' as
$$ update public.notifications set read = true where user_id = auth.uid() and not read $$;

-- Android background service
create function public.register_device(p_token text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(coalesce(p_token, '')) not between 32 and 100 then raise exception 'ডিভাইস ঠিক নেই'; end if;
  insert into private.devices (token, user_id, last_id) values (p_token, auth.uid(), coalesce((select max(id) from public.notifications where user_id = auth.uid()), 0))
  on conflict (token) do update set user_id = excluded.user_id, last_id = excluded.last_id, seen_at = now();
end $$;
create function public.forget_device(p_token text) returns void language sql security definer set search_path = '' as
$$ delete from private.devices where token = p_token $$;
create function public.device_poll(p_token text, p_lat float8 default null, p_lng float8 default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d private.devices; p public.profiles; items jsonb; begin
  select * into d from private.devices where token = p_token;
  if d.token is null then return '{"keep":false,"items":[]}'; end if;
  select * into p from public.profiles where id = d.user_id;
  if p.role = 'rider' and p.status = 'active' then
    update public.riders set seen_at = now(), lat = coalesce(p_lat, lat), lng = coalesce(p_lng, lng) where id = p.id and is_online;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'kind', n.kind, 'order_id', n.order_id) order by n.id), '[]') into items
    from public.notifications n where n.user_id = d.user_id and n.id > d.last_id and not n.read and n.created_at > now() - interval '1 hour';
  update private.devices set seen_at = now(), last_id = coalesce((select max(id) from public.notifications where user_id = d.user_id), 0) where token = p_token;
  return jsonb_build_object('items', items, 'keep', p.status in ('active','restricted') and (
    exists (select 1 from public.riders where id = p.id and is_online) or exists (select 1 from public.shops where id = p.id and is_open)
    or exists (select 1 from public.orders where closed_at is null and p.id in (customer_id, shop_id, rider_id))));
end $$;
