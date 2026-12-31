-- 2.1: updates inside the app, a rider who can be followed closely, and a place for a Google Maps key
-- shell: the oldest APK that can show these pages. bundle: the signed list of files (tools/release.mjs). sha and size belong to the APK behind url.
alter table public.app_releases add column shell int, add column bundle jsonb, add column sha text, add column size bigint;
alter table public.app_settings add column google_key text not null default '' check (google_key = '' or google_key ~ '^[A-Za-z0-9_-]{20,80}$');

-- The rider is almost there: told once per order, whichever way his place came in
alter table public.orders add column near_at timestamptz;
create function private.rider_moved() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.orders; begin
  for r in select * from public.orders where rider_id = new.id and status = 'picked' and near_at is null and lat is not null and private.km(new.lat, new.lng, lat, lng) < 0.35 loop
    update public.orders set near_at = now() where id = r.id;
    perform private.notify(r.customer_id, 'রাইডার কাছে এসে গেছে', '৪ সংখ্যার কোড হাতে রাখুন', 'arrived', r.id);
  end loop;
  return null;
end $$;
revoke all on function private.rider_moved() from public, anon, authenticated;
create trigger rider_moved after update of lat, lng on public.riders for each row when (new.lat is not null and (new.lat, new.lng) is distinct from (old.lat, old.lng)) execute function private.rider_moved();

-- Only the place of the rider, for a page that asks every few seconds
create function public.track(o bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('lat', d.lat, 'lng', d.lng, 'age', extract(epoch from now() - d.seen_at)::int, 'status', r.status)
  from public.orders r join public.riders d on d.id = r.rider_id
  where r.id = o and r.closed_at is null and (auth.uid() in (r.customer_id, r.shop_id, r.rider_id) or private.is_admin()) $$;
revoke all on function public.track(bigint) from public, anon; grant execute on function public.track(bigint) to authenticated;

-- While a rider has an order in hand his phone reports every 5 seconds, otherwise every 15
create or replace function public.device_poll(p_token text, p_lat float8 default null, p_lng float8 default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d private.devices; p public.profiles; items jsonb; begin
  select * into d from private.devices where token = p_token;
  if d.token is null then return '{"keep":false,"items":[]}'; end if;
  select * into p from public.profiles where id = d.user_id;
  if p.role = 'rider' and p.status = 'active' then
    update public.riders set seen_at = now(), lat = coalesce(p_lat, lat), lng = coalesce(p_lng, lng) where id = p.id and is_online;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'kind', n.kind, 'order_id', n.order_id) order by n.id), '[]') into items
    from public.notifications n where n.user_id = d.user_id and n.id > d.last_id and not n.read and n.created_at > now() - interval '1 hour';
  update public.messages set got_at = now() where to_id = d.user_id and got_at is null;
  update private.devices set seen_at = now(), last_id = coalesce((select max(id) from public.notifications where user_id = d.user_id), 0) where token = p_token;
  return jsonb_build_object('items', items, 'every', case when p.role = 'rider' and exists (select 1 from public.orders where closed_at is null and rider_id = p.id) then 5 else 15 end,
    'keep', p.status in ('active','restricted') and (
    exists (select 1 from public.riders where id = p.id and is_online) or exists (select 1 from public.shops where id = p.id and is_open)
    or exists (select 1 from public.orders where closed_at is null and p.id in (customer_id, shop_id, rider_id))));
end $$;

