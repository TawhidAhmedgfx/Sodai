-- 2.0: what the separate admin app needs. Phone, address and NID leave the database only through admin functions.

-- One row per person, with sums from orders that really ended. An online payment counts once the shop has seen it.
create function public.admin_directory(p_role text, p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); col text; q text := private.norm(coalesce(p->>'q', '')); out jsonb; begin
  if p_role not in ('customer','seller','rider') then raise exception 'ধরন বাছুন'; end if;
  -- only names from this list ever reach the query text
  col := case p->>'sort' when 'name' then 'lower(name)' when 'phone' then 'phone' when 'place' then 'place' when 'status' then 'status' when 'done' then 'done' when 'failed' then 'failed' when 'money' then 'money' when 'online' then 'online' else 'created_at' end;
  execute format($q$
    with o as (select %1$s as who, count(*) filter (where status = 'delivered') done, count(*) filter (where status in ('cancelled','rejected','expired','returned')) failed, count(*) n,
        coalesce(sum(%2$s) filter (where status = 'delivered' and (coalesce(collected, 'cash') = 'cash' or paid_at is not null or cash_settled_at is not null)), 0) money, max(created_at) last_order
      from public.orders where %1$s is not null group by 1),
    r as (select u.id, u.name, u.phone, u.photo, u.status, u.created_at, u.address, u.warnings, i.nid, s.name shop_name, s.photo shop_photo, s.is_open, d.vehicle,
        (d.is_online and d.seen_at > now() - interval '15 minutes') is true online, coalesce(s.area_id, u.area_id) area_id, a.name place, a.union_name, coalesce(s.address, u.address) full_address,
        case when $1 = 'rider' then (select array_agg(z.name order by z.name) from public.rider_areas ra join public.areas z on z.id = ra.area_id where ra.rider_id = u.id)
          else (select array_agg(z.name order by ab.rank) from public.area_bazars ab join public.areas z on z.id = ab.bazar_id where ab.area_id = coalesce(s.area_id, u.area_id)) end bazars,
        coalesce(o.n, 0) orders, coalesce(o.done, 0) done, coalesce(o.failed, 0) failed, coalesce(o.money, 0) money, o.last_order
      from public.profiles u left join public.private_info i on i.user_id = u.id left join public.shops s on s.id = u.id left join public.riders d on d.id = u.id
        left join public.areas a on a.id = coalesce(s.area_id, u.area_id) left join o on o.who = u.id
      where u.role = $1
        and ($2 = '' or position($2 in private.norm(concat_ws(' ', u.name, u.phone, s.name, u.local_name, a.name))) > 0)
        and ($3 is null or u.status = $3)
        and ($4 is null or coalesce(s.area_id, u.area_id) = $4 or exists (select 1 from public.area_bazars ab where ab.area_id = coalesce(s.area_id, u.area_id) and ab.bazar_id = $4) or exists (select 1 from public.rider_areas ra where ra.rider_id = u.id and ra.area_id = $4))
        and ($5 is null or u.created_at >= $5::timestamp at time zone 'Asia/Dhaka') and ($6 is null or u.created_at < ($6::date + 1)::timestamp at time zone 'Asia/Dhaka'))
    select jsonb_build_object('total', (select count(*) from r), 'money', (select coalesce(sum(money), 0) from r), 'done', (select coalesce(sum(done), 0) from r),
      'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from r order by %3$s %4$s nulls last, id limit $7 offset $8) x), '[]'))$q$,
    case p_role when 'customer' then 'customer_id' when 'seller' then 'shop_id' else 'rider_id' end,
    case p_role when 'customer' then 'items_total + fare' when 'seller' then 'items_total' else 'fare' end,
    col, case when coalesce((p->>'desc')::boolean, true) then 'desc' else 'asc' end)
  into out using p_role, q, nullif(p->>'status', ''), (p->>'area')::int, nullif(p->>'from', '')::date, nullif(p->>'to', '')::date, least(greatest(coalesce((p->>'limit')::int, 50), 1), 5000), greatest(coalesce((p->>'offset')::int, 0), 0);
  return out;
end $$;

-- Where everybody is now. A customer is on it only while his order is running.
create function public.admin_map() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); begin
  return jsonb_build_object(
    'shops', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'lat', s.lat, 'lng', s.lng, 'open', s.is_open)) from public.shops s where s.lat is not null and private.is_active(s.id)), '[]'),
    'riders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', p.name, 'phone', p.phone, 'lat', r.lat, 'lng', r.lng, 'seen_at', r.seen_at, 'jobs', (select count(*) from public.orders o where o.rider_id = r.id and o.closed_at is null)))
      from public.riders r join public.profiles p on p.id = r.id where r.lat is not null and r.is_online and r.seen_at > now() - interval '15 minutes'), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status, 'shop', o.shop_name, 'name', o.customer_name, 'area', o.area_name, 'lat', o.lat, 'lng', o.lng, 'late', o.deliver_by < now()) order by o.id) from public.orders o where o.closed_at is null), '[]'));
end $$;

-- ===== New versions =====
create table public.app_releases (
  app text not null check (app in ('main','admin','pc')), code int not null check (code > 0), version text not null check (length(version) between 1 and 20),
  notes text not null default '' check (length(notes) <= 1000), url text not null check (url ~ '^https://'), required boolean not null default false,
  created_at timestamptz not null default now(), primary key (app, code)
);
alter table public.app_releases enable row level security;
revoke all on public.app_releases from anon, authenticated; grant select on public.app_releases to anon, authenticated; grant all on public.app_releases to service_role;
create policy everyone on public.app_releases for select to anon, authenticated using (true);
create function public.admin_publish(p_app text, p_code int, p_version text, p_notes text, p_url text, p_required boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); top int; begin
  select max(code) into top from public.app_releases where app = p_app;
  if p_code is null or p_code < 1 then raise exception 'ভার্সন নম্বর লিখুন'; end if;
  if top is not null and p_code < top then raise exception 'এর চেয়ে নতুন ভার্সন (%) আগেই দেওয়া আছে', top; end if;
  if coalesce(p_url, '') !~ '^https://' then raise exception 'লিংক https:// দিয়ে শুরু হবে'; end if;
  insert into public.app_releases (app, code, version, notes, url, required) values (p_app, p_code, trim(p_version), left(trim(coalesce(p_notes, '')), 1000), p_url, coalesce(p_required, false))
  on conflict (app, code) do update set version = excluded.version, notes = excluded.notes, url = excluded.url, required = excluded.required;
  -- apps older than 2.0 look here
  if p_app = 'main' then update public.app_settings set apk_version = p_code, apk_url = p_url where id; end if;
  perform private.log(null, 'release', p_app || ' ' || p_version);
end $$;
create function public.admin_unpublish(p_app text, p_code int) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); r public.app_releases; begin
  delete from public.app_releases where app = p_app and code = p_code;
  if p_app = 'main' then
    select * into r from public.app_releases where app = 'main' order by code desc limit 1;
    update public.app_settings set apk_version = coalesce(r.code, 1), apk_url = coalesce(r.url, '') where id;
  end if;
end $$;
insert into storage.buckets (id, name, public, file_size_limit) values ('releases', 'releases', true, 50000000);
create policy releases_insert on storage.objects for insert to authenticated with check (bucket_id = 'releases' and (select private.is_admin()));

do $$ declare f text; begin
  foreach f in array array['public.admin_directory(text,jsonb)','public.admin_map()','public.admin_publish(text,int,text,text,text,boolean)','public.admin_unpublish(text,int)'] loop
    execute 'revoke all on function '||f||' from public, anon'; execute 'grant execute on function '||f||' to authenticated'; end loop;
end $$;
drop function private.patch(regprocedure, text, text);
