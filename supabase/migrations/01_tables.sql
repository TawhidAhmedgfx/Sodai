-- Sodai: tables, row level security, storage. All money is whole taka.
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table public.app_settings (
  id boolean primary key default true check (id),
  app_open boolean not null default true,
  notice text not null default '',
  fare_base int not null default 10 check (fare_base >= 0),
  fare_per_km int not null default 10 check (fare_per_km >= 0),
  fare_min int not null default 20 check (fare_min >= 0),
  accept_minutes int not null default 5 check (accept_minutes between 1 and 60),
  delivery_minutes int not null default 45 check (delivery_minutes between 10 and 600),
  commission jsonb not null default '[{"upto":200,"fee":3},{"upto":1000,"fee":5},{"upto":null,"fee":10}]',
  wallet_floor int not null default -50,
  warn_limit int not null default 3 check (warn_limit between 1 and 20),
  bkash_number text not null default '',
  support_phone text not null default '',
  banned_words text[] not null default array['সিগারেট','বিড়ি','বিড়ি','তামাক','জর্দা','গুল','গাঁজা','ইয়াবা','ইয়াবা','ফেনসিডিল','মদ','cigarette','biri','tamak','jorda','ganja','yaba','phensedyl','alcohol','tobacco','vape'],
  apk_version int not null default 1,
  apk_url text not null default ''
);
insert into public.app_settings default values;

create table public.areas (
  id serial primary key,
  name text not null unique check (length(trim(name)) > 1),
  fare int not null default 20 check (fare >= 0),
  lat double precision, lng double precision,
  active boolean not null default true
);

create table public.categories (
  id serial primary key,
  name text not null unique check (length(trim(name)) > 1),
  icon text not null default 'package',
  keywords text not null default '',
  needs_review boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('customer','seller','rider','admin')),
  name text not null check (length(trim(name)) between 2 and 80),
  phone text not null unique check (phone ~ '^01[3-9][0-9]{8}$'),
  phone2 text check (phone2 is null or phone2 ~ '^01[3-9][0-9]{8}$'),
  father_name text, local_name text,
  area_id int references public.areas,
  address text, holding text, photo text,
  lat double precision, lng double precision,
  status text not null default 'active' check (status in ('active','pending','restricted','banned')),
  status_reason text,
  warnings int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.profiles (role, status);

-- Only the person and the admin can see this
create table public.private_info (
  user_id uuid primary key references public.profiles on delete cascade,
  nid text, bkash text, device_ids text[] not null default '{}'
);

create table public.shops (
  id uuid primary key references public.profiles on delete cascade, -- one shop per seller
  name text not null check (length(trim(name)) between 2 and 80),
  category_id int not null references public.categories,
  area_id int not null references public.areas,
  address text, photo text,
  lat double precision, lng double precision,
  is_open boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.riders (
  id uuid primary key references public.profiles on delete cascade,
  vehicle text not null default 'রিকশা',
  is_online boolean not null default false,
  lat double precision, lng double precision, seen_at timestamptz
);
create table public.rider_areas (
  rider_id uuid references public.riders on delete cascade,
  area_id int references public.areas on delete cascade,
  primary key (rider_id, area_id)
);

create table public.products (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops on delete cascade,
  category_id int not null references public.categories,
  name text not null check (length(trim(name)) between 1 and 100),
  unit text not null default '১ পিস' check (length(unit) <= 40),
  price int not null check (price between 1 and 1000000),
  photo text,
  keywords text not null default '' check (length(keywords) <= 300),
  in_stock boolean not null default true,
  status text not null default 'active' check (status in ('active','pending','banned')),
  status_reason text,
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products (shop_id);
create index on public.products (category_id);
create index on public.products using gin (search_text extensions.gin_trgm_ops);

-- One row = words that mean the same thing (চাল, chal, rice)
create table private.synonyms (id serial primary key, words text[] not null);

create table public.orders (
  id bigint generated always as identity (start with 1001) primary key,
  customer_id uuid not null references public.profiles,
  shop_id uuid not null references public.shops,
  rider_id uuid references public.riders,
  status text not null default 'placed' check (status in
    ('placed','accepted','ready','assigned','picked','delivered','rejected','expired','cancelled','returned')),
  shop_name text not null, customer_name text not null, customer_phone text not null,
  area_id int not null references public.areas, area_name text not null,
  address text not null, lat double precision, lng double precision, note text,
  items_total int not null, fare int not null, commission int not null,
  accept_by timestamptz not null, deliver_by timestamptz,
  call_rider uuid references public.riders, called_at timestamptz,
  seller_tick timestamptz, rider_tick timestamptz,
  accepted_at timestamptz, ready_at timestamptz, assigned_at timestamptz,
  picked_at timestamptz, delivered_at timestamptz, cash_settled_at timestamptz,
  closed_at timestamptz, close_reason text,
  late_notified boolean not null default false, call_notified boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.orders (customer_id, created_at desc);
create index on public.orders (shop_id, created_at desc);
create index on public.orders (rider_id, created_at desc);
create index on public.orders (status);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders on delete cascade,
  product_id bigint references public.products on delete set null,
  name text not null, unit text not null, photo text,
  price int not null, qty int not null check (qty between 1 and 99)
);
create index on public.order_items (order_id);

create table private.order_codes (
  order_id bigint primary key references public.orders on delete cascade,
  code text not null, tries int not null default 0
);
create table private.offer_declines (
  order_id bigint references public.orders on delete cascade,
  rider_id uuid references public.riders on delete cascade,
  primary key (order_id, rider_id)
);

create table public.wallets (
  shop_id uuid primary key references public.shops on delete cascade,
  balance int not null default 0
);
create table public.wallet_tx (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops on delete cascade,
  amount int not null, kind text not null check (kind in ('topup','commission','adjust')),
  order_id bigint references public.orders, note text,
  created_at timestamptz not null default now()
);
create index on public.wallet_tx (shop_id, created_at desc);
create table public.topups (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops on delete cascade,
  amount int not null check (amount between 10 and 50000),
  trx_id text not null unique,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(), decided_at timestamptz
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  title text not null, body text not null default '',
  kind text not null default 'info', order_id bigint references public.orders on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, id desc);

create table public.moderation_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles on delete set null,
  user_id uuid references public.profiles on delete cascade,
  product_id bigint references public.products on delete set null,
  action text not null, reason text,
  created_at timestamptz not null default now()
);
create table public.blocklist (
  kind text not null check (kind in ('phone','nid','bkash','device','name')),
  value text not null,
  user_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, value, user_id)
);

-- Android background service asks for news with this token
create table private.devices (
  token text primary key check (length(token) >= 32),
  user_id uuid not null references public.profiles on delete cascade,
  last_id bigint not null default 0,
  seen_at timestamptz not null default now()
);
create table private.attempts (key text primary key, n int not null default 0, since timestamptz not null default now());
create table private.secrets (name text primary key, value text not null);
insert into private.secrets values ('pin_pepper', encode(extensions.gen_random_bytes(32), 'hex'));

-- Helpers for the rules below
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and status = 'active') $$;
create function private.is_active(u uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = u and status = 'active') $$;
revoke all on all functions in schema private from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_admin(), private.is_active(uuid) to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['app_settings','areas','categories','profiles','private_info','shops','riders','rider_areas','products',
    'orders','order_items','wallets','wallet_tx','topups','notifications','moderation_log','blocklist'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
  foreach t in array array['synonyms','order_codes','offer_declines','devices','attempts','secrets'] loop
    execute format('alter table private.%I enable row level security', t);
  end loop;
end $$;

grant select on public.app_settings, public.areas, public.categories, public.shops, public.products to anon;
create policy everyone on public.app_settings for select to anon, authenticated using (true);
create policy everyone on public.areas for select to anon, authenticated using (true);
create policy everyone on public.categories for select to anon, authenticated using (true);
create policy active_shops on public.shops for select to anon, authenticated using (private.is_active(id));
create policy own on public.shops for select to authenticated using (id = (select auth.uid()));
create policy active_products on public.products for select to anon, authenticated using (status = 'active' and private.is_active(shop_id));
create policy own on public.products for select to authenticated using (shop_id = (select auth.uid()));

create policy own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own on public.private_info for select to authenticated using (user_id = (select auth.uid()));
create policy own on public.riders for select to authenticated using (id = (select auth.uid()));
create policy own on public.rider_areas for select to authenticated using (rider_id = (select auth.uid()));
create policy own on public.wallets for select to authenticated using (shop_id = (select auth.uid()));
create policy own on public.wallet_tx for select to authenticated using (shop_id = (select auth.uid()));
create policy own on public.topups for select to authenticated using (shop_id = (select auth.uid()));
create policy own on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy mine on public.orders for select to authenticated
  using ((select auth.uid()) in (customer_id, shop_id, rider_id));
create policy mine on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (select auth.uid()) in (o.customer_id, o.shop_id, o.rider_id)));

-- What people may write themselves. Everything else goes through functions.
grant update (name, phone2, father_name, local_name, area_id, address, holding, photo, lat, lng) on public.profiles to authenticated;
create policy own_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) and status <> 'banned') with check (id = (select auth.uid()));
grant update (name, category_id, area_id, address, photo, lat, lng, is_open) on public.shops to authenticated;
create policy own_update on public.shops for update to authenticated
  using (id = (select auth.uid()) and (private.is_active(id) or not is_open)) with check (id = (select auth.uid()));
grant insert (shop_id, category_id, name, unit, price, photo, keywords, in_stock) on public.products to authenticated;
grant update (category_id, name, unit, price, photo, keywords, in_stock) on public.products to authenticated;
grant delete on public.products to authenticated;
create policy own_insert on public.products for insert to authenticated
  with check (shop_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = shop_id and p.status in ('active','pending')));
create policy own_update on public.products for update to authenticated using (shop_id = (select auth.uid()) and status <> 'banned') with check (shop_id = (select auth.uid()));
create policy own_delete on public.products for delete to authenticated using (shop_id = (select auth.uid()) and status <> 'banned');

grant update on public.app_settings to authenticated;
create policy admin_write on public.app_settings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
grant insert, update on public.areas, public.categories to authenticated;
grant usage on all sequences in schema public to authenticated;
create policy admin_insert on public.areas for insert to authenticated with check ((select private.is_admin()));
create policy admin_update on public.areas for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_insert on public.categories for insert to authenticated with check ((select private.is_admin()));
create policy admin_update on public.categories for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

alter publication supabase_realtime add table public.notifications;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, array['image/jpeg','image/webp','image/png']);
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy photos_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

insert into public.areas (name, fare) values ('বেড়া বাজার', 20), ('দক্ষিণ বনগ্রাম', 20);
insert into public.categories (name, icon, keywords, needs_review, sort) values
  ('মুদিখানা', 'store', 'mudikhana grocery mudi dokan', false, 1),
  ('চাল ও ডাল', 'wheat', 'chal dal rice lentil', false, 2),
  ('সবজি', 'carrot', 'sobji shobji vegetable torkari', false, 3),
  ('ফল', 'apple', 'fol fruit', false, 4),
  ('মাছ', 'fish', 'mach machh fish', false, 5),
  ('মাংস ও ডিম', 'beef', 'mangsho dim meat egg', false, 6),
  ('দুধ ও মিষ্টি', 'milk', 'dudh mishti milk sweet doi', false, 7),
  ('ফার্মেসি', 'pill', 'pharmacy oshudh medicine', true, 8),
  ('বেকারি ও নাস্তা', 'croissant', 'bakery nasta snacks biscuit', false, 9),
  ('কসমেটিকস', 'sparkles', 'cosmetics beauty', false, 10),
  ('ঘরের জিনিস', 'home', 'household ghor jinis', false, 11),
  ('খাতা কলম', 'pencil', 'stationery khata kolom boi', false, 12),
  ('ইলেকট্রিক ও হার্ডওয়্যার', 'plug', 'electric hardware', false, 13),
  ('অন্যান্য', 'package', 'other onnanno', false, 14);
insert into private.synonyms (words) select string_to_array(w, ',') from unnest(array[
 'চাল,চাউল,chal,chaul,rice','ডাল,dal,daal,lentil','মসুর,moshur,masur','মুগ,mug,moong','আটা,ata,atta','ময়দা,ময়দা,moyda,maida,flour','সুজি,suji',
 'তেল,tel,oil','সয়াবিন,সয়াবিন,soyabin,soybean','সরিষা,shorisha,sorisha,mustard','লবণ,লবন,নুন,lobon,nun,salt','চিনি,chini,sugar','গুড়,গুড়,gur,molasses',
 'আলু,alu,aloo,potato','পেঁয়াজ,পেঁয়াজ,পিয়াজ,peyaj,piyaj,onion','রসুন,roshun,rosun,garlic','আদা,ada,ginger','মরিচ,morich,chili,chilli','হলুদ,holud,turmeric','জিরা,jira,cumin','মসলা,মশলা,moshla,masala,spice',
 'বেগুন,begun,brinjal,eggplant','টমেটো,tomato,tometo','শসা,shosha,cucumber','লাউ,lau,gourd','কুমড়া,কুমড়া,kumra,pumpkin','ফুলকপি,fulkopi,cauliflower','বাঁধাকপি,badhakopi,cabbage','শিম,shim,bean','পটল,potol','করলা,korola','ঢেঁড়স,ঢেঁড়স,dherosh,okra','গাজর,gajor,carrot','শাক,shak,spinach','লেবু,lebu,lemon','ধনেপাতা,dhonepata,coriander',
 'আম,am,mango','কলা,kola,banana','আপেল,apel,apple','কমলা,komola,orange','আঙুর,আঙ্গুর,angur,grape','পেঁপে,pepe,papaya','পেয়ারা,পেয়ারা,peyara,guava','তরমুজ,tormuj,watermelon',
 'মাছ,mach,machh,fish','ইলিশ,ilish,hilsa','রুই,rui','কাতলা,katla','পাঙ্গাস,pangas','তেলাপিয়া,তেলাপিয়া,telapia,tilapia','চিংড়ি,চিংড়ি,chingri,shrimp,prawn',
 'মাংস,mangsho,mangso,meat','গরু,goru,beef','খাসি,khasi,mutton','মুরগি,মুরগী,murgi,chicken','ডিম,dim,egg',
 'দুধ,dudh,milk','দই,doi,yogurt,curd','মিষ্টি,mishti,misti,sweet','ঘি,ghee,ghi','মাখন,makhon,butter',
 'বিস্কুট,biskut,biscuit','পাউরুটি,রুটি,pauruti,ruti,bread','কেক,cake','চানাচুর,chanachur','চিপস,chips','মুড়ি,মুড়ি,muri','চিড়া,চিড়া,chira','নুডলস,noodles','চা,cha,tea','কফি,coffee,kofi','পানি,pani,water',
 'সাবান,shaban,saban,soap','শ্যাম্পু,shampoo','ডিটারজেন্ট,detergent,powder','টুথপেস্ট,toothpaste,pest','ব্রাশ,brush',
 'ওষুধ,ঔষধ,oshudh,osudh,medicine','নাপা,napa,paracetamol,প্যারাসিটামল','স্যালাইন,saline,orsaline',
 'খাতা,khata,notebook','কলম,kolom,pen','পেন্সিল,pencil','বই,boi,book','বাল্ব,লাইট,bulb,light','ব্যাটারি,battery','মোমবাতি,mombati,candle','কয়েল,কয়েল,koyel,coil']) w;
