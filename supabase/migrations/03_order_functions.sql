create function public.place_order(p_shop uuid, p_items jsonb, p_area int, p_address text, p_lat float8 default null, p_lng float8 default null, p_note text default null, p_expect int default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('customer'); c public.app_settings; s public.shops; a public.areas;
  total int; n int; f int; fee int; oid bigint; bal int; begin
  select * into c from public.app_settings;
  if not c.app_open then raise exception 'অ্যাপে অর্ডার নেওয়া এখন বন্ধ আছে'; end if;
  select * into s from public.shops where id = p_shop and private.is_active(id);
  if s.id is null then raise exception 'দোকানটি পাওয়া যায়নি'; end if;
  if not s.is_open then raise exception 'দোকান এখন বন্ধ আছে'; end if;
  select balance into bal from public.wallets where shop_id = p_shop;
  if coalesce(bal, 0) <= c.wallet_floor then raise exception 'দোকানটি এখন অর্ডার নিতে পারছে না'; end if;
  select * into a from public.areas where id = p_area and active;
  if a.id is null then raise exception 'এলাকা বাছাই করুন'; end if;
  if length(trim(coalesce(p_address, ''))) not between 3 and 300 then raise exception 'ঠিকানা লিখুন'; end if;
  perform pg_advisory_xact_lock(hashtext(me.id::text));
  if (select count(*) from public.orders where customer_id = me.id and closed_at is null) >= 5 then
    raise exception 'একসাথে ৫টির বেশি অর্ডার চালু রাখা যায় না'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'ঝুড়ি খালি'; end if;

  select sum(p.price * i.qty), count(*) into total, n
    from (select (x->>'id')::bigint id, sum((x->>'qty')::int)::int qty from jsonb_array_elements(p_items) x group by 1) i
    join public.products p on p.id = i.id and p.shop_id = p_shop and p.status = 'active' and p.in_stock and i.qty between 1 and 99;
  if n is distinct from (select count(distinct (x->>'id'))::int from jsonb_array_elements(p_items) x) then
    raise exception 'কোনো একটি পণ্য এখন আর নেই। ঝুড়ি দেখে নিন'; end if;
  f := public.quote_fare(p_shop, p_area, p_lat, p_lng);
  if p_expect is not null and p_expect <> total + f then raise exception 'দাম বদলে গেছে। ঝুড়ি আবার দেখে নিন'; end if;
  select (t->>'fee')::int into fee from jsonb_array_elements(c.commission) with ordinality x(t, k)
    where t->>'upto' is null or total <= (t->>'upto')::int order by k limit 1;

  insert into public.orders (customer_id, shop_id, shop_name, customer_name, customer_phone, area_id, area_name, address, lat, lng, note, items_total, fare, commission, accept_by)
  values (me.id, p_shop, s.name, me.name, me.phone, a.id, a.name, trim(p_address), p_lat, p_lng, nullif(left(trim(p_note), 300), ''), total, f, coalesce(fee, 0), now() + make_interval(mins => c.accept_minutes))
  returning id into oid;
  insert into public.order_items (order_id, product_id, name, unit, photo, price, qty)
    select oid, p.id, p.name, p.unit, p.photo, p.price, i.qty
    from (select (x->>'id')::bigint id, sum((x->>'qty')::int)::int qty from jsonb_array_elements(p_items) x group by 1) i join public.products p on p.id = i.id;
  insert into private.order_codes (order_id, code)
    select oid, lpad(((get_byte(b, 0) * 65536 + get_byte(b, 1) * 256 + get_byte(b, 2)) % 10000)::text, 4, '0') from (select extensions.gen_random_bytes(3) b) r;
  perform private.notify(p_shop, 'নতুন অর্ডার #' || oid, me.name || ', ' || a.name || '। মোট ৳' || total || '। ' || c.accept_minutes || ' মিনিটের মধ্যে গ্রহণ করুন', 'new_order', oid);
  return oid;
exception when invalid_text_representation then raise exception 'ঝুড়িতে সমস্যা আছে';
end $$;

-- Row-locks the order and checks that the caller owns that side of it.
-- A restricted person may still finish an order that is already running.
create function private.lock_order(o bigint, variadic roles text[]) returns public.orders language plpgsql security definer set search_path = '' as $$
declare me public.profiles; r public.orders; begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.status not in ('active','restricted') or not me.role = any(roles) then raise exception 'এই কাজের অনুমতি নেই'; end if;
  select * into r from public.orders where id = o for update;
  if r.id is null or (me.role <> 'admin' and me.id not in (r.customer_id, r.shop_id, coalesce(r.rider_id, r.shop_id))) then
    raise exception 'অর্ডার পাওয়া যায়নি'; end if;
  return r;
end $$;

create function public.accept_order(o bigint, p_minutes int default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); m int; begin
  if r.status <> 'placed' then raise exception 'এই অর্ডার আর গ্রহণ করা যাবে না'; end if;
  if r.accept_by < now() then raise exception 'গ্রহণ করার সময় শেষ হয়ে গেছে'; end if;
  m := least(greatest(coalesce(p_minutes, (select delivery_minutes from public.app_settings)), 10), 600);
  update public.orders set status = 'accepted', accepted_at = now(), deliver_by = now() + make_interval(mins => m) where id = o;
  perform private.notify(r.customer_id, 'অর্ডার গ্রহণ হয়েছে', r.shop_name || ' আপনার অর্ডার গোছাচ্ছে। ' || m || ' মিনিটের মধ্যে পৌঁছাবে', 'order', o);
end $$;

create function public.reject_order(o bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); w text := left(trim(coalesce(p_reason, '')), 200); begin
  if r.status not in ('placed','accepted','ready') then raise exception 'এখন আর বাতিল করা যাবে না'; end if;
  if length(w) < 2 then raise exception 'কারণ লিখুন'; end if;
  update public.orders set status = 'rejected', closed_at = now(), close_reason = w where id = o;
  perform private.notify(r.customer_id, 'দোকান অর্ডার নিতে পারেনি', 'কারণ: ' || w || '। অন্য দোকান থেকে নিতে পারেন', 'order', o);
end $$;

create function public.mark_ready(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); begin
  if r.status <> 'accepted' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  update public.orders set status = 'ready', ready_at = now() where id = o;
  perform private.notify(r.customer_id, 'অর্ডার রেডি', 'প্যাকিং শেষ। এখন রাইডার ডাকা হচ্ছে', 'order', o);
end $$;

-- Riders who can take this order now
create function private.free_riders(o bigint) returns table (id uuid, name text, photo text, vehicle text, km float8, lat float8, lng float8)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.photo, r.vehicle, private.km(s.lat, s.lng, r.lat, r.lng), r.lat, r.lng
  from public.orders ord join public.shops s on s.id = ord.shop_id
    join public.rider_areas ra on ra.area_id = ord.area_id
    join public.riders r on r.id = ra.rider_id join public.profiles p on p.id = r.id
  where ord.id = o and p.status = 'active' and r.is_online and r.seen_at > now() - interval '15 minutes'
    and (select count(*) from public.orders x where x.rider_id = r.id and x.status in ('assigned','picked')) < 2
  order by 5 nulls last, p.name limit 50
$$;
create function public.nearby_riders(o bigint) returns table (id uuid, name text, photo text, vehicle text, km float8, lat float8, lng float8)
language plpgsql security definer set search_path = '' as $$
begin perform private.lock_order(o, 'seller', 'admin'); return query select * from private.free_riders(o); end $$;

create function public.call_riders(o bigint, p_rider uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); ids uuid[]; begin
  if r.status <> 'ready' then raise exception 'আগে অর্ডার রেডি করুন'; end if;
  select coalesce(array_agg(f.id), '{}') into ids from private.free_riders(o) f where p_rider is null or f.id = p_rider;
  if p_rider is not null and cardinality(ids) = 0 then raise exception 'এই রাইডার এখন ফ্রি নেই'; end if;
  update public.orders set call_rider = p_rider, called_at = now(), call_notified = false where id = o;
  delete from private.offer_declines where order_id = o;
  perform private.notify(x, 'ডেলিভারির ডাক #' || o, r.shop_name || ' থেকে ' || r.area_name || '। ভাড়া ৳' || r.fare, 'offer', o) from unnest(ids) x;
  return cardinality(ids);
end $$;

create function public.rider_offers() returns table (id bigint, shop_name text, shop_area text, shop_address text, area_name text, address text, fare int, items_total int, items int, km float8, called_at timestamptz, deliver_by timestamptz, direct boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me('rider'); begin
  return query select o.id, o.shop_name, a.name, s.address, o.area_name, o.address, o.fare, o.items_total,
      (select count(*)::int from public.order_items i where i.order_id = o.id), private.km(s.lat, s.lng, r.lat, r.lng), o.called_at, o.deliver_by, o.call_rider is not null
    from public.orders o join public.shops s on s.id = o.shop_id join public.areas a on a.id = s.area_id join public.riders r on r.id = me.id
    where o.status = 'ready' and o.called_at is not null and r.is_online and (o.call_rider is null or o.call_rider = me.id)
      and exists (select 1 from public.rider_areas ra where ra.rider_id = me.id and ra.area_id = o.area_id)
      and not exists (select 1 from private.offer_declines d where d.order_id = o.id and d.rider_id = me.id)
    order by o.called_at;
end $$;

create function public.answer_offer(o bigint, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me('rider'); r public.orders; begin
  select * into r from public.orders where id = o for update; -- the first rider to get this lock wins
  if r.id is null or r.status <> 'ready' or r.called_at is null or (r.call_rider is not null and r.call_rider <> me.id)
    or not exists (select 1 from public.rider_areas where rider_id = me.id and area_id = r.area_id) then
    raise exception 'এই ডাক আর খালি নেই'; end if;
  if not coalesce(p_yes, false) then
    insert into private.offer_declines values (o, me.id) on conflict do nothing;
    if r.call_rider = me.id then
      update public.orders set call_rider = null, called_at = null where id = o;
      perform private.notify(r.shop_id, 'রাইডার আসতে পারবে না', me.name || ' না করেছে। অন্য রাইডার ডাকুন', 'order', o);
    end if;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext(me.id::text));
  if (select count(*) from public.orders x where x.rider_id = me.id and x.status in ('assigned','picked')) >= 2 then
    raise exception 'আগে হাতের ডেলিভারি শেষ করুন'; end if;
  update public.orders set status = 'assigned', rider_id = me.id, assigned_at = now(), seller_tick = null, rider_tick = null where id = o;
  perform private.notify(r.shop_id, 'রাইডার আসছে', me.name || ' অর্ডার #' || o || ' নিতে আসছে', 'order', o);
  perform private.notify(r.customer_id, 'রাইডার ঠিক হয়েছে', me.name || ' আপনার অর্ডার নিয়ে আসবে', 'order', o);
end $$;

-- Rider or seller undoes the match before the goods change hands
create function public.release_order(o bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'rider', 'seller'); begin
  if r.status <> 'assigned' then raise exception 'এখন আর রাইডার বদলানো যাবে না'; end if;
  update public.orders set status = 'ready', rider_id = null, call_rider = null, called_at = null, assigned_at = null, seller_tick = null, rider_tick = null where id = o;
  perform private.notify(case when auth.uid() = r.rider_id then r.shop_id else r.rider_id end, 'রাইডার বদল #' || o, coalesce(nullif(left(trim(p_reason), 200), ''), 'অন্য রাইডার ডাকা হবে'), 'order', o);
end $$;

-- Both sides tick when the goods change hands
create function public.tick_handover(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller', 'rider'); both_done boolean; begin
  if r.status <> 'assigned' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  if auth.uid() = r.shop_id then r.seller_tick := coalesce(r.seller_tick, now()); else r.rider_tick := coalesce(r.rider_tick, now()); end if;
  both_done := r.seller_tick is not null and r.rider_tick is not null;
  update public.orders set seller_tick = r.seller_tick, rider_tick = r.rider_tick,
    status = case when both_done then 'picked' else status end, picked_at = case when both_done then now() end where id = o;
  if both_done then
    perform private.notify(r.customer_id, 'অর্ডার রাস্তায়', 'রাইডার পণ্য নিয়ে রওনা হয়েছে। হাতে পেয়ে ৪ সংখ্যার কোড দিন', 'order', o);
  else
    perform private.notify(case when auth.uid() = r.shop_id then r.rider_id else r.shop_id end, 'পণ্য হাতবদল #' || o, 'অন্যজন টিক দিয়েছে। আপনিও টিক দিন', 'order', o);
  end if;
end $$;

create function public.complete_delivery(o bigint, p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'rider'); k private.order_codes; bal int; begin
  if r.status <> 'picked' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  select * into k from private.order_codes where order_id = o for update;
  if k.tries >= 8 then raise exception 'অনেকবার ভুল কোড দেওয়া হয়েছে। অ্যাডমিনকে ফোন করুন'; end if;
  if k.code is distinct from trim(p_code) then
    update private.order_codes set tries = tries + 1 where order_id = o; -- must be saved, so no exception here
    return false;
  end if;
  perform private.finish_order(r);
  return true;
end $$;

create function private.finish_order(r public.orders) returns void language plpgsql security definer set search_path = '' as $$
declare bal int; begin
  update public.orders set status = 'delivered', delivered_at = now(), closed_at = now() where id = r.id;
  insert into public.wallet_tx (shop_id, amount, kind, order_id) values (r.shop_id, -r.commission, 'commission', r.id);
  update public.wallets set balance = balance - r.commission where shop_id = r.shop_id returning balance into bal;
  perform private.notify(r.customer_id, 'অর্ডার পৌঁছে গেছে', 'Sodai ব্যবহার করার জন্য ধন্যবাদ', 'order', r.id);
  perform private.notify(r.shop_id, 'ডেলিভারি শেষ #' || r.id, 'রাইডারের কাছে আপনার ৳' || r.items_total || ' আছে। হাতে পেলে টিক দিন', 'order', r.id);
  if bal <= 0 then perform private.notify(r.shop_id, 'ওয়ালেটে টাকা নেই', 'ব্যালেন্স ৳' || bal || '। অর্ডার চালু রাখতে টাকা যোগ করুন', 'wallet'); end if;
end $$;

-- Customer not found or refused. Goods go back to the shop, no commission.
create function public.return_order(o bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'rider'); w text := left(trim(coalesce(p_reason, '')), 200); begin
  if r.status <> 'picked' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  if length(w) < 2 then raise exception 'কারণ লিখুন'; end if;
  update public.orders set status = 'returned', closed_at = now(), close_reason = w where id = o;
  perform private.notify(r.customer_id, 'অর্ডার ফেরত গেছে', 'কারণ: ' || w, 'order', o);
  perform private.notify(r.shop_id, 'পণ্য ফেরত আসছে #' || o, 'কারণ: ' || w, 'order', o);
  perform private.notify_admins('অর্ডার ফেরত #' || o, r.customer_name || ': ' || w, 'admin', o);
end $$;

create function public.confirm_cash(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); begin
  if r.status <> 'delivered' or r.cash_settled_at is not null then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  update public.orders set cash_settled_at = now() where id = o;
  perform private.notify(r.rider_id, 'দোকান টাকা পেয়েছে', 'অর্ডার #' || o || ' এর ৳' || r.items_total || ' বুঝে পেয়েছে', 'order', o);
end $$;

create function public.cancel_order(o bigint, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'customer', 'admin'); adm boolean := auth.uid() <> r.customer_id;
  w text := nullif(left(trim(coalesce(p_reason, '')), 200), ''); begin
  if r.closed_at is not null then raise exception 'অর্ডারটি আগেই শেষ হয়েছে'; end if;
  if not adm and r.status not in ('placed','accepted') then raise exception 'প্যাকিং শেষ। বাতিল করতে দোকানে ফোন করুন'; end if;
  if adm and w is null then raise exception 'কারণ লিখুন'; end if;
  w := coalesce(w, 'কাস্টমার বাতিল করেছে');
  update public.orders set status = 'cancelled', closed_at = now(), close_reason = w where id = o;
  perform private.notify(u, 'অর্ডার বাতিল #' || o, w, 'order', o) from unnest(array[r.shop_id, r.rider_id, case when adm then r.customer_id end]) u;
  if adm then insert into public.moderation_log (admin_id, action, reason) values (auth.uid(), 'cancel_order #' || o, w); end if;
end $$;

-- Everything one order page needs, only what the viewer may know
create function public.get_order(o bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r public.orders; u uuid := auth.uid(); adm boolean := private.is_admin(); begin
  select * into r from public.orders where id = o;
  if u is null or r.id is null or not (adm or u in (r.customer_id, r.shop_id) or u is not distinct from r.rider_id) then raise exception 'অর্ডার পাওয়া যায়নি'; end if;
  return to_jsonb(r) || jsonb_build_object(
    'now', now(),
    'items', (select jsonb_agg(to_jsonb(i) order by i.id) from public.order_items i where i.order_id = o),
    'code', case when u = r.customer_id and r.closed_at is null then (select code from private.order_codes where order_id = o) end,
    'shop', (select jsonb_build_object('name', s.name, 'photo', s.photo, 'address', s.address, 'area', a.name, 'lat', s.lat, 'lng', s.lng, 'phone', p.phone, 'category_id', s.category_id)
      from public.shops s join public.profiles p on p.id = s.id join public.areas a on a.id = s.area_id where s.id = r.shop_id),
    'rider', (select jsonb_build_object('name', p.name, 'photo', p.photo, 'phone', p.phone, 'vehicle', d.vehicle)
      || case when r.closed_at is null or adm then jsonb_build_object('lat', d.lat, 'lng', d.lng, 'seen_at', d.seen_at) else '{}'::jsonb end
      from public.riders d join public.profiles p on p.id = d.id where d.id = r.rider_id));
end $$;

-- Every minute: unanswered and late orders
create function private.tick() returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders; begin
  for r in select * from public.orders where status = 'placed' and accept_by < now() for update skip locked loop
    update public.orders set status = 'expired', closed_at = now(), close_reason = 'দোকান সময়মতো সাড়া দেয়নি' where id = r.id;
    perform private.notify(r.customer_id, 'দোকান সাড়া দেয়নি', 'অন্য দোকান থেকে একই পণ্য নিতে পারেন', 'order', r.id);
    perform private.notify(r.shop_id, 'অর্ডার ছুটে গেছে #' || r.id, 'সময়মতো গ্রহণ করা হয়নি', 'order', r.id);
  end loop;
  for r in select * from public.orders where status in ('accepted','ready','assigned','picked') and deliver_by < now() and not late_notified for update skip locked loop
    update public.orders set late_notified = true where id = r.id;
    perform private.notify(u, 'দেরি হচ্ছে #' || r.id, 'ডেলিভারির সময় পার হয়ে গেছে', 'order', r.id) from unnest(array[r.shop_id, r.rider_id]) u;
    perform private.notify_admins('দেরি হচ্ছে #' || r.id, r.shop_name || ' থেকে ' || r.area_name, 'admin', r.id);
  end loop;
  for r in select * from public.orders where status = 'ready' and called_at < now() - interval '4 minutes' and not call_notified for update skip locked loop
    update public.orders set call_notified = true where id = r.id;
    perform private.notify(r.shop_id, 'রাইডার সাড়া দেয়নি #' || r.id, 'আবার ডাকুন বা অন্য কাউকে বাছুন', 'order', r.id);
  end loop;
  update public.riders set is_online = false where is_online and seen_at < now() - interval '2 hours';
  delete from public.notifications where created_at < now() - interval '60 days';
  delete from private.attempts where since < now() - interval '1 day';
end $$;
create extension if not exists pg_cron;
select cron.schedule('sodai-tick', '* * * * *', 'select private.tick()');
