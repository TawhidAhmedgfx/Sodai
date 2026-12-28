-- ===== Used only by the "account" edge function (service role) =====
create function public.svc_pepper() returns text language sql stable security definer set search_path = '' as
$$ select value from private.secrets where name = 'pin_pepper' $$;

-- Counts tries per key. false = too many
create function public.svc_try(p_key text, p_max int, p_minutes int) returns boolean language plpgsql security definer set search_path = '' as $$
declare c int; begin
  insert into private.attempts as a (key, n) values (p_key, 1)
  on conflict (key) do update set n = case when a.since < now() - make_interval(mins => p_minutes) then 1 else a.n + 1 end,
    since = case when a.since < now() - make_interval(mins => p_minutes) then now() else a.since end
  returning n into c;
  return c <= p_max;
end $$;
create function public.svc_clear_try(p_key text) returns void language sql security definer set search_path = '' as
$$ delete from private.attempts where key = p_key $$;

create function public.svc_admin_code_ok(p_code text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.secrets where name = 'admin_setup' and value = encode(extensions.digest(upper(trim(p_code)), 'sha256'), 'hex')) $$;

-- Raises a readable message when this person may not open an account
create function public.svc_check_register(p jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
declare r text := p->>'role'; begin
  if r not in ('customer','seller','rider','admin') or r is null then raise exception 'অ্যাকাউন্টের ধরন বাছুন'; end if;
  if r = 'admin' and not public.svc_admin_code_ok(coalesce(p->>'admin_code', '')) then raise exception 'অ্যাডমিন কোড ঠিক নেই'; end if;
  if coalesce(p->>'phone', '') !~ '^01[3-9][0-9]{8}$' then raise exception 'মোবাইল নম্বর ঠিক নেই'; end if;
  if nullif(p->>'phone2', '') !~ '^01[3-9][0-9]{8}$' then raise exception 'দ্বিতীয় নম্বর ঠিক নেই'; end if;
  if length(trim(coalesce(p->>'name', ''))) not between 2 and 80 then raise exception 'নাম লিখুন'; end if;
  if exists (select 1 from public.profiles where phone = p->>'phone') then raise exception 'এই নম্বরে অ্যাকাউন্ট আছে। লগইন করুন'; end if;
  if exists (select 1 from public.blocklist b where (b.kind = 'phone' and b.value in (p->>'phone', p->>'phone2')) or (b.kind = 'nid' and b.value = p->>'nid')
      or (b.kind = 'bkash' and b.value = p->>'bkash') or (b.kind = 'phone' and b.value = p->>'bkash') or (b.kind = 'device' and b.value = p->>'device')) then
    raise exception 'এই তথ্য দিয়ে অ্যাকাউন্ট খোলা যাবে না। অ্যাডমিনকে ফোন করুন'; end if;
  if r <> 'admin' and not exists (select 1 from public.areas where id = (p->>'area_id')::int and active) then raise exception 'এলাকা বাছুন'; end if;
  if r in ('seller','rider') then
    if coalesce(p->>'nid', '') !~ '^([0-9]{10}|[0-9]{13}|[0-9]{17})$' then raise exception 'NID নম্বর ১০, ১৩ বা ১৭ সংখ্যার হবে'; end if;
    if exists (select 1 from public.private_info i join public.profiles x on x.id = i.user_id where i.nid = p->>'nid' and x.role = r) then raise exception 'এই NID দিয়ে অ্যাকাউন্ট আছে'; end if;
    if nullif(p->>'bkash', '') !~ '^01[3-9][0-9]{8}$' then raise exception 'বিকাশ নম্বর ঠিক নেই'; end if;
  end if;
  if r = 'seller' and (length(trim(coalesce(p->>'shop_name', ''))) not between 2 and 80 or not exists (select 1 from public.categories where id = (p->>'category_id')::int and active)) then
    raise exception 'দোকানের নাম ও ধরন দিন'; end if;
  if r = 'rider' and coalesce(jsonb_array_length(p->'areas'), 0) = 0 then raise exception 'কোন কোন এলাকায় যাবেন বাছুন'; end if;
end $$;

create function public.svc_register(p_user uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r text := p->>'role'; same text; begin
  perform public.svc_check_register(p);
  insert into public.profiles (id, role, name, phone, phone2, father_name, local_name, area_id, address, holding, lat, lng, status)
  values (p_user, r, trim(p->>'name'), p->>'phone', nullif(p->>'phone2', ''), nullif(left(p->>'father_name', 80), ''), nullif(left(p->>'local_name', 80), ''),
    (p->>'area_id')::int, nullif(left(p->>'address', 300), ''), nullif(left(p->>'holding', 40), ''), (p->>'lat')::float8, (p->>'lng')::float8,
    case when r in ('seller','rider') then 'pending' else 'active' end);
  insert into public.private_info (user_id, nid, bkash, device_ids) values (p_user, nullif(p->>'nid', ''), nullif(p->>'bkash', ''),
    case when length(coalesce(p->>'device', '')) >= 16 then array[left(p->>'device', 100)] else '{}' end);
  if r = 'seller' then
    insert into public.shops (id, name, category_id, area_id, address, lat, lng) values (p_user, trim(p->>'shop_name'), (p->>'category_id')::int, (p->>'area_id')::int, nullif(left(p->>'address', 300), ''), (p->>'lat')::float8, (p->>'lng')::float8);
    insert into public.wallets (shop_id) values (p_user);
  elsif r = 'rider' then
    insert into public.riders (id, vehicle) values (p_user, coalesce(nullif(left(p->>'vehicle', 40), ''), 'রিকশা'));
    insert into public.rider_areas select distinct p_user, a.id from jsonb_array_elements_text(p->'areas') x join public.areas a on a.id = x::int and a.active;
  elsif r = 'admin' then
    delete from private.secrets where name = 'admin_setup'; -- the code works once
  end if;
  if r in ('seller','rider') then
    select string_agg(distinct b.value, ', ') into same from public.blocklist b where b.kind = 'name' and b.value = private.norm(p->>'name');
    perform private.notify_admins(case r when 'seller' then 'নতুন সেলার' else 'নতুন রাইডার' end || ' অনুমোদনের অপেক্ষায়',
      trim(p->>'name') || coalesce(', ' || nullif(p->>'shop_name', ''), '') || case when same is not null then '। সাবধান: এই নামে একজন ব্যান আছে' else '' end);
  end if;
end $$;

-- ===== Admin panel =====
create function private.log(u uuid, act text, why text, prod bigint default null) returns void language sql security definer set search_path = '' as
$$ insert into public.moderation_log (admin_id, user_id, action, reason, product_id) values (auth.uid(), u, act, why, prod) $$;

create function public.admin_set_status(p_user uuid, p_status text, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); t public.profiles; w text := nullif(left(trim(coalesce(p_reason, '')), 300), ''); o record; begin
  select * into t from public.profiles where id = p_user for update;
  if t.id is null or t.role = 'admin' then raise exception 'এই অ্যাকাউন্ট বদলানো যাবে না'; end if;
  if p_status not in ('active','restricted','banned') then raise exception 'অবস্থা ঠিক নেই'; end if;
  if p_status <> 'active' and w is null then raise exception 'কারণ লিখুন'; end if;
  update public.profiles set status = p_status, status_reason = case when p_status = 'active' then null else w end,
    warnings = case when p_status = 'active' then 0 else warnings end where id = p_user;
  delete from public.blocklist where user_id = p_user;
  if p_status <> 'active' then
    update public.shops set is_open = false where id = p_user;
    update public.riders set is_online = false where id = p_user;
    for o in select id, customer_id from public.orders where shop_id = p_user and status = 'placed' for update loop
      update public.orders set status = 'cancelled', closed_at = now(), close_reason = 'দোকানটি এখন বন্ধ' where id = o.id;
      perform private.notify(o.customer_id, 'অর্ডার বাতিল #' || o.id, 'দোকানটি এখন বন্ধ। অন্য দোকান থেকে নিন', 'order', o.id);
    end loop;
  end if;
  if p_status = 'banned' then
    insert into public.blocklist (kind, value, user_id)
      select k, v, p_user from (
        select 'phone' k, t.phone v union select 'phone', t.phone2 union select 'name', private.norm(t.name)
        union select 'nid', i.nid from public.private_info i where i.user_id = p_user
        union select 'bkash', i.bkash from public.private_info i where i.user_id = p_user
        union select 'device', d from public.private_info i, unnest(i.device_ids) d where i.user_id = p_user) x where v is not null and v <> ''
      on conflict do nothing;
    delete from auth.sessions where user_id = p_user;
  end if;
  perform private.log(p_user, case when p_status = 'active' then case t.status when 'pending' then 'approve' else 'unlock' end else p_status end, w);
  perform private.notify(p_user, case when p_status = 'active' then case t.status when 'pending' then 'অ্যাকাউন্ট অনুমোদন হয়েছে' else 'অ্যাকাউন্ট আবার চালু' end
    when p_status = 'restricted' then 'অ্যাকাউন্ট সাময়িক বন্ধ' else 'অ্যাকাউন্ট ব্যান হয়েছে' end, coalesce('কারণ: ' || w, 'এখন কাজ শুরু করতে পারেন'), 'account');
end $$;

create function public.admin_warn(p_user uuid, p_reason text) returns int language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); t public.profiles; w text := nullif(left(trim(coalesce(p_reason, '')), 300), ''); lim int; begin
  if w is null then raise exception 'কারণ লিখুন'; end if;
  update public.profiles set warnings = warnings + 1 where id = p_user and role <> 'admin' and status in ('active','restricted') returning * into t;
  if t.id is null then raise exception 'এই অ্যাকাউন্টে সতর্কতা দেওয়া যাবে না'; end if;
  select warn_limit into lim from public.app_settings;
  perform private.log(p_user, 'warn', w);
  perform private.notify(p_user, 'সতর্কতা ' || t.warnings || '/' || lim, 'কারণ: ' || w, 'account');
  if t.warnings >= lim and t.status = 'active' then perform public.admin_set_status(p_user, 'restricted', lim || 'টি সতর্কতা হয়েছে। শেষ কারণ: ' || w); end if;
  return t.warnings;
end $$;

create function public.admin_set_product(p_id bigint, p_status text, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); p public.products; w text := nullif(left(trim(coalesce(p_reason, '')), 300), ''); begin
  if p_status not in ('active','banned') then raise exception 'অবস্থা ঠিক নেই'; end if;
  if p_status = 'banned' and w is null then raise exception 'কারণ লিখুন'; end if;
  update public.products set status = p_status, status_reason = case when p_status = 'banned' then w end where id = p_id returning * into p;
  if p.id is null then raise exception 'পণ্যটি পাওয়া যায়নি'; end if;
  perform private.log(p.shop_id, case p_status when 'active' then 'product_ok' else 'product_ban' end, coalesce(p.name || ': ' || w, p.name), p_id);
  perform private.notify(p.shop_id, case p_status when 'active' then 'পণ্য অনুমোদন হয়েছে' else 'পণ্য বন্ধ করা হয়েছে' end, p.name || coalesce('। কারণ: ' || w, ''), 'account');
end $$;

create function public.admin_decide_topup(p_id bigint, p_ok boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); t public.topups; begin
  update public.topups set status = case when p_ok then 'approved' else 'rejected' end, decided_at = now() where id = p_id and status = 'pending' returning * into t;
  if t.id is null then raise exception 'এটা আগেই দেখা হয়েছে'; end if;
  if p_ok then
    update public.wallets set balance = balance + t.amount where shop_id = t.shop_id;
    insert into public.wallet_tx (shop_id, amount, kind, note) values (t.shop_id, t.amount, 'topup', t.trx_id);
  end if;
  perform private.log(t.shop_id, case when p_ok then 'topup_ok' else 'topup_no' end, '৳' || t.amount || ', ' || t.trx_id);
  perform private.notify(t.shop_id, case when p_ok then 'ওয়ালেটে টাকা যোগ হয়েছে' else 'টাকার অনুরোধ বাতিল' end, '৳' || t.amount || ', TrxID ' || t.trx_id, 'wallet');
end $$;

create function public.admin_adjust_wallet(p_shop uuid, p_amount int, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); w text := nullif(left(trim(coalesce(p_note, '')), 200), ''); begin
  if w is null then raise exception 'কারণ লিখুন'; end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then raise exception 'টাকার পরিমাণ ঠিক নেই'; end if;
  update public.wallets set balance = balance + p_amount where shop_id = p_shop;
  if not found then raise exception 'দোকানটি পাওয়া যায়নি'; end if;
  insert into public.wallet_tx (shop_id, amount, kind, note) values (p_shop, p_amount, 'adjust', w);
  perform private.log(p_shop, 'wallet', '৳' || p_amount || ': ' || w);
  perform private.notify(p_shop, 'ওয়ালেট বদল হয়েছে', '৳' || p_amount || '। ' || w, 'wallet');
end $$;

-- Customer lost the code but got the goods: admin closes the order by phone
create function public.admin_finish_order(o bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'admin'); begin
  if r.status <> 'picked' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  if length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'কারণ লিখুন'; end if;
  perform private.finish_order(r);
  perform private.log(r.shop_id, 'finish_order #' || o, left(trim(p_reason), 200));
end $$;

create function public.admin_edit_user(p_user uuid, p_name text, p_phone2 text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); begin
  update public.profiles set name = trim(p_name), phone2 = nullif(trim(p_phone2), '') where id = p_user;
  perform private.log(p_user, 'edit', trim(p_name));
end $$;

create function public.admin_stats() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me('admin'); d timestamptz := date_trunc('day', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'; begin
  return jsonb_build_object(
    'customers', (select count(*) from public.profiles where role = 'customer'),
    'sellers', (select count(*) from public.profiles where role = 'seller' and status = 'active'),
    'riders', (select count(*) from public.profiles where role = 'rider' and status = 'active'),
    'open_shops', (select count(*) from public.shops where is_open),
    'online_riders', (select count(*) from public.riders where is_online and seen_at > now() - interval '15 minutes'),
    'pending_sellers', (select count(*) from public.profiles where role = 'seller' and status = 'pending'),
    'pending_riders', (select count(*) from public.profiles where role = 'rider' and status = 'pending'),
    'pending_products', (select count(*) from public.products where status = 'pending'),
    'pending_topups', (select count(*) from public.topups where status = 'pending'),
    'running', (select count(*) from public.orders where closed_at is null),
    'late', (select count(*) from public.orders where closed_at is null and deliver_by < now()),
    'today_orders', (select count(*) from public.orders where created_at >= d),
    'today_delivered', (select count(*) from public.orders where delivered_at >= d),
    'today_sales', (select coalesce(sum(items_total), 0) from public.orders where delivered_at >= d),
    'today_commission', (select coalesce(sum(commission), 0) from public.orders where delivered_at >= d),
    'total_commission', (select coalesce(sum(commission), 0) from public.orders where status = 'delivered'),
    'days', (select jsonb_agg(jsonb_build_object('day', g::date, 'orders', (select count(*) from public.orders where delivered_at >= g at time zone 'Asia/Dhaka' and delivered_at < (g + interval '1 day') at time zone 'Asia/Dhaka')) order by g)
      from generate_series((d at time zone 'Asia/Dhaka') - interval '6 days', d at time zone 'Asia/Dhaka', interval '1 day') g));
end $$;

-- ===== Who may call what =====
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_active(uuid) to anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to %s', f,
      case when f::text ~ '^(public\.)?svc_' then 'service_role'
           when f::text ~ '^(public\.)?(search_products|quote_fare|device_poll|forget_device)\(' then 'anon, authenticated'
           else 'authenticated' end);
  end loop;
end $$;
