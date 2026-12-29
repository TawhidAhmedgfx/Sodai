-- 1.3: paying the shop by bKash, Nagad or QR with a TrxID that the shop checks itself, and chat inside an order.
-- Sodai never touches the money. There is no gateway: "paid" means the shop has seen the money and said so.
create table public.shop_pay (
  shop_id uuid not null references public.shops on delete cascade,
  kind text not null check (kind in ('bkash','nagad','rocket','qr')),
  phone text check (phone ~ '^01[3-9][0-9]{8}$'), qr text check (length(qr) < 500),
  active boolean not null default true, primary key (shop_id, kind), check (phone is not null or qr is not null)
);
create table public.payments (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders on delete cascade,
  shop_id uuid not null, customer_id uuid not null,
  method text not null, sender text not null, trx_id text not null, amount int not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')), reason text,
  created_at timestamptz not null default now(), decided_at timestamptz
);
create unique index payments_trx on public.payments (trx_id) where status <> 'rejected';
create unique index payments_one_open on public.payments (order_id) where status <> 'rejected';
create index on public.payments (order_id);
alter table public.orders
  add column paid_at timestamptz, add column collected text check (collected in ('cash','online')),
  add column refund_due boolean not null default false, add column refunded_at timestamptz;

create table public.messages (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders on delete cascade,
  from_id uuid not null references public.profiles on delete cascade, to_id uuid not null references public.profiles on delete cascade,
  body text not null default '' check (length(body) <= 1000), image text,
  created_at timestamptz not null default now(), got_at timestamptz, read_at timestamptz
);
create index on public.messages (order_id, id); create index on public.messages (to_id) where got_at is null;

do $$ declare t text; begin
  foreach t in array array['shop_pay','payments','messages'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t); execute format('grant all on public.%I to service_role', t); end loop;
end $$;
grant insert (shop_id, kind, phone, qr, active), update (shop_id, kind, phone, qr, active), delete on public.shop_pay to authenticated;
create policy own on public.shop_pay for all to authenticated using (shop_id = (select auth.uid())) with check (shop_id = (select auth.uid()));
create policy admin_read on public.shop_pay for select to authenticated using ((select private.is_admin()));
create policy mine on public.payments for select to authenticated using ((select auth.uid()) in (shop_id, customer_id));
create policy admin_read on public.payments for select to authenticated using ((select private.is_admin()));
create policy mine on public.messages for select to authenticated using ((select auth.uid()) in (from_id, to_id)); -- nobody else, not even the admin
alter publication supabase_realtime add table public.messages;

-- ===== Payment =====
-- How this shop can be paid. Only the kinds: numbers and QR pictures come with the order, once the fare is settled.
create function public.shop_pay_kinds(p_shop uuid) returns text[] language sql stable security definer set search_path = '' as
$$ select coalesce(array_agg(kind order by kind), '{}') from public.shop_pay where shop_id = p_shop and active $$;

create function private.open_payment(o bigint) returns public.payments language sql stable security definer set search_path = '' as
$$ select * from public.payments where order_id = o and status <> 'rejected' $$;

-- false: this TrxID was used before. It is not an exception, because the note to the admin has to stay.
create function public.submit_payment(o bigint, p_method text, p_sender text, p_trx text) returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'customer'); t text := upper(regexp_replace(coalesce(p_trx, ''), '\s', '', 'g')); n text := regexp_replace(coalesce(p_sender, ''), '\D', '', 'g'); begin
  if r.status not in ('accepted','ready','assigned','picked') then raise exception 'এই অর্ডারে এখন টাকা দেওয়া যাবে না'; end if;
  if r.fare_by is not null then raise exception 'আগে ভাড়া ঠিক হোক, তারপর টাকা দিন'; end if;
  if not exists (select 1 from public.shop_pay where shop_id = r.shop_id and kind = p_method and active) then raise exception 'দোকান এই মাধ্যমে টাকা নেয় না'; end if;
  if n !~ '^01[3-9][0-9]{8}$' then raise exception 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটা লিখুন'; end if;
  if t !~ '^[A-Z0-9]{6,20}$' then raise exception 'TrxID ঠিক নেই'; end if;
  if (private.open_payment(o)).id is not null then raise exception 'এই অর্ডারের টাকার তথ্য আগেই দেওয়া হয়েছে'; end if;
  if exists (select 1 from public.payments where trx_id = t and (status <> 'rejected' or order_id <> o)) or exists (select 1 from public.topups where trx_id = t) then
    perform private.notify_admins('একই TrxID দুইবার', r.customer_name || ', অর্ডার #' || o || ', TrxID ' || t, 'admin', o); return false; end if;
  insert into public.payments (order_id, shop_id, customer_id, method, sender, trx_id, amount) values (o, r.shop_id, r.customer_id, p_method, n, t, r.items_total + r.fare);
  perform private.notify(r.shop_id, 'টাকা এসেছে কিনা দেখুন', 'অর্ডার #' || o || ': ৳' || (r.items_total + r.fare) || ', TrxID ' || t, 'pay', o);
  return true;
exception when unique_violation then return false;
end $$;

create function public.decide_payment(p_id bigint, p_ok boolean, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments; r public.orders; begin
  select * into p from public.payments where id = p_id;
  if p.id is null then raise exception 'পেমেন্ট পাওয়া যায়নি'; end if;
  r := private.lock_order(p.order_id, 'seller', 'admin');
  select * into p from public.payments where id = p_id for update;
  if p.status <> 'pending' then raise exception 'এটার উত্তর আগেই দেওয়া হয়েছে'; end if;
  update public.payments set status = case when p_ok then 'approved' else 'rejected' end, reason = nullif(left(trim(coalesce(p_reason, '')), 200), ''), decided_at = now() where id = p_id;
  if p_ok then
    update public.orders set paid_at = now(), refund_due = (closed_at is not null and status <> 'delivered') where id = r.id;
    perform private.notify(r.customer_id, 'টাকা পেয়েছে দোকান', '৳' || p.amount || ' বুঝে পেয়েছে', 'pay', r.id);
    if r.rider_id is not null then perform private.notify(r.rider_id, 'টাকা দেওয়া হয়ে গেছে #' || r.id, 'কাস্টমারের কাছ থেকে টাকা নেবেন না', 'pay', r.id); end if;
  else perform private.notify(r.customer_id, 'টাকা মেলেনি', coalesce(nullif(trim(p_reason), ''), 'TrxID মিলিয়ে আবার দিন') || '। না হলে নগদ দিতে পারেন', 'pay', r.id); end if;
  if private.is_admin() then insert into public.moderation_log (admin_id, action, reason) values (auth.uid(), case when p_ok then 'pay_ok #' else 'pay_no #' end || r.id, p.trx_id); end if;
end $$;

-- A paid order that does not arrive: the shop owes the customer
create function private.refund_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.closed_at is not null and old.closed_at is null and new.status <> 'delivered' and new.paid_at is not null then
    new.refund_due := true;
    perform private.notify(new.shop_id, 'টাকা ফেরত দিন #' || new.id, new.customer_name || ' কে ৳' || (new.items_total + new.fare) || ' ফেরত দিয়ে টিক দিন', 'pay', new.id);
    perform private.notify(new.customer_id, 'টাকা ফেরত পাবেন', new.shop_name || ' আপনাকে ৳' || (new.items_total + new.fare) || ' ফেরত দেবে', 'pay', new.id);
  end if; return new;
end $$;
create trigger refund_guard before update on public.orders for each row execute function private.refund_guard();
create function public.mark_refunded(o bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'seller'); begin
  if not r.refund_due or r.refunded_at is not null then raise exception 'এই অর্ডারে ফেরতের কিছু নেই'; end if;
  update public.orders set refunded_at = now() where id = o;
  perform private.notify(r.customer_id, 'দোকান টাকা ফেরত দিয়েছে', '৳' || (r.items_total + r.fare) || '। না পেলে অ্যাডমিনকে ফোন করুন', 'pay', o);
end $$;

select private.patch('private.ask_fare(public.orders,text,int,text)', $a$if amount is null or$a$, $b$if (private.open_payment(r.id)).id is not null then raise exception 'টাকা দেওয়ার পর ভাড়া বদলানো যায় না'; end if;
  if amount is null or$b$);

drop function public.complete_delivery(bigint, text);
create function public.complete_delivery(o bigint, p_code text, p_online boolean default false) returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'rider'); k private.order_codes; begin
  if r.status <> 'picked' then raise exception 'অর্ডারটি এই ধাপে নেই'; end if;
  if r.paid_at is null and not coalesce(p_online, false) and (private.open_payment(o)).id is not null then raise exception 'কাস্টমার অনলাইনে টাকা দিয়েছে বলেছে। দোকানকে ফোন করে জেনে নিন'; end if;
  select * into k from private.order_codes where order_id = o for update;
  if k.tries >= 8 then raise exception 'অনেকবার ভুল কোড দেওয়া হয়েছে। অ্যাডমিনকে ফোন করুন'; end if;
  if k.code is distinct from trim(p_code) then
    update private.order_codes set tries = tries + 1 where order_id = o; -- must be saved, so no exception here
    return false;
  end if;
  update public.orders set collected = case when r.paid_at is not null or coalesce(p_online, false) then 'online' else 'cash' end where id = o returning * into r;
  perform private.finish_order(r);
  return true;
end $$;
-- Cash: the rider brings the shop its money. Online: the shop has everything and gives the rider his fare.
-- Either way the shop's tick (confirm_cash) closes the account.
select private.patch('private.finish_order(public.orders)', $a$'রাইডারের কাছে আপনার ৳' || r.items_total || ' আছে। হাতে পেলে টিক দিন'$a$, $b$case when r.collected = 'online' then 'রাইডারকে ভাড়া ৳' || r.fare || ' দিয়ে টিক দিন' else 'রাইডারের কাছে আপনার ৳' || r.items_total || ' আছে। হাতে পেলে টিক দিন' end$b$);
select private.patch('public.confirm_cash(bigint)', $a$perform private.notify(r.rider_id, 'দোকান টাকা পেয়েছে', 'অর্ডার #' || o || ' এর ৳' || r.items_total || ' বুঝে পেয়েছে', 'order', o);$a$,
  $b$if r.collected = 'online' then perform private.notify(r.rider_id, 'দোকান ভাড়া দিয়েছে', 'অর্ডার #' || o || ' এর ভাড়া ৳' || r.fare || '। না পেলে দোকানকে জানান', 'order', o);
  else perform private.notify(r.rider_id, 'দোকান টাকা পেয়েছে', 'অর্ডার #' || o || ' এর ৳' || r.items_total || ' বুঝে পেয়েছে', 'order', o); end if;$b$);
-- Paid before the goods left: the fare is given at the counter, so the account is closed with the delivery
alter table public.orders add column fare_given boolean not null default false;
select private.patch('public.tick_handover(bigint)', $a$set status = 'picked',$a$, $b$set status = 'picked', fare_given = (paid_at is not null),$b$);
select private.patch('private.finish_order(public.orders)', $a$closed_at = now(), commission = fee$a$, $b$closed_at = now(), cash_settled_at = case when r.fare_given then now() end, commission = fee$b$);
select private.patch('private.finish_order(public.orders)', $a$case when r.collected = 'online' then$a$, $b$case when r.fare_given then 'টাকার হিসাব আগেই শেষ' when r.collected = 'online' then$b$);

-- ===== Chat =====
create function private.other_side(r public.orders, p_with text) returns uuid language sql immutable set search_path = '' as
$$ select case p_with when 'customer' then r.customer_id when 'seller' then r.shop_id when 'rider' then r.rider_id end $$;
create function private.in_order(o text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.orders where id::text = o and auth.uid() in (customer_id, shop_id, rider_id) and (closed_at is null or closed_at > now() - interval '1 day')) $$;
revoke all on function private.in_order(text) from public, anon; grant execute on function private.in_order(text) to authenticated;

create function public.send_message(o bigint, p_with text, p_body text default '', p_image text default null) returns bigint language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'customer', 'seller', 'rider'); u uuid := auth.uid(); w uuid := private.other_side(r, p_with); b text := left(trim(coalesce(p_body, '')), 1000); i bigint; nm text; begin
  if w is null or w = u then raise exception 'এই মানুষকে এখন লেখা যাবে না'; end if;
  if r.closed_at < now() - interval '1 day' then raise exception 'অর্ডার শেষ, আর লেখা যাবে না'; end if;
  if b = '' and p_image is null then raise exception 'কিছু লিখুন'; end if;
  if p_image is not null and p_image not like o || '/' || u || '/%' then raise exception 'ছবিটি পাঠানো যাচ্ছে না'; end if;
  if (select count(*) from public.messages where from_id = u and created_at > now() - interval '1 minute') >= 30 then raise exception 'একটু ধীরে লিখুন'; end if;
  insert into public.messages (order_id, from_id, to_id, body, image) values (o, u, w, b, p_image) returning id into i;
  nm := case when u = r.shop_id then r.shop_name when u = r.customer_id then r.customer_name else (select name from public.profiles where id = u) end;
  -- one note per talk, not one per line
  delete from public.notifications where user_id = w and order_id = o and kind = 'chat' and title = nm || ' লিখেছে' and not read;
  perform private.notify(w, nm || ' লিখেছে', case when b = '' then 'ছবি পাঠিয়েছে' else left(b, 120) end, 'chat', o);
  return i;
end $$;
-- The talk with one person. Reading it marks it as read.
create function public.read_chat(o bigint, p_with text) returns setof public.messages language plpgsql security definer set search_path = '' as $$
declare r public.orders := private.lock_order(o, 'customer', 'seller', 'rider'); u uuid := auth.uid(); w uuid := private.other_side(r, p_with); begin
  update public.messages set read_at = now(), got_at = coalesce(got_at, now()) where order_id = o and to_id = u and from_id = w and read_at is null;
  update public.notifications set read = true where user_id = u and order_id = o and kind = 'chat' and not read;
  return query select * from public.messages m where m.order_id = o and u in (m.from_id, m.to_id) and w in (m.from_id, m.to_id) order by m.id desc limit 200;
end $$;
create function public.got_messages() returns void language sql security definer set search_path = '' as
$$ update public.messages set got_at = now() where to_id = auth.uid() and got_at is null $$;
select private.patch('public.device_poll(text,float8,float8)', '  update private.devices set seen_at = now(),', '  update public.messages set got_at = now() where to_id = d.user_id and got_at is null;
  update private.devices set seen_at = now(),');
select private.patch('private.tick()', $a$  delete from public.notifications where created_at$a$, $b$  delete from public.messages where created_at < now() - interval '60 days';
  delete from public.notifications where created_at$b$);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('chat', 'chat', false, 2097152, array['image/jpeg','image/webp','image/png']);
create policy chat_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[2] = (select auth.uid())::text and private.in_order((storage.foldername(name))[1]));
create policy chat_select on storage.objects for select to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[2] = (select auth.uid())::text or exists (select 1 from public.messages m where m.image = name and m.to_id = (select auth.uid()))));

select private.patch('public.get_order(bigint)', $a$'now', now(),$a$, $b$'now', now(), 'customer_photo', (select photo from public.profiles where id = r.customer_id),
    'pay', case when r.accepted_at is not null and r.fare_by is null and (r.closed_at is null) then coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'phone', x.phone, 'qr', x.qr) order by x.kind) from public.shop_pay x where x.shop_id = r.shop_id and x.active), '[]') else '[]'::jsonb end,
    'payment', (select case when u is not distinct from r.rider_id then jsonb_build_object('status', y.status) else jsonb_build_object('id', y.id, 'method', y.method, 'sender', y.sender, 'trx_id', y.trx_id, 'amount', y.amount, 'status', y.status, 'reason', y.reason) end from public.payments y where y.order_id = o order by y.id desc limit 1),
    'unread', (select coalesce(jsonb_object_agg(z.w, z.n), '{}') from (select case m.from_id when r.customer_id then 'customer' when r.shop_id then 'seller' else 'rider' end w, count(*) n from public.messages m where m.order_id = o and m.to_id = u and m.read_at is null group by 1) z),$b$);

do $$ declare f text; begin
  foreach f in array array['public.submit_payment(bigint,text,text,text)','public.decide_payment(bigint,boolean,text)','public.mark_refunded(bigint)','public.complete_delivery(bigint,text,boolean)','public.send_message(bigint,text,text,text)','public.read_chat(bigint,text)','public.got_messages()','public.shop_pay_kinds(uuid)'] loop
    execute 'revoke all on function '||f||' from public, anon'; execute 'grant execute on function '||f||' to authenticated'; end loop;
  grant execute on function public.shop_pay_kinds(uuid) to anon;
  foreach f in array array['private.open_payment(bigint)','private.refund_guard()','private.other_side(public.orders,text)'] loop
    execute 'revoke all on function '||f||' from public, anon, authenticated'; end loop;
end $$;
