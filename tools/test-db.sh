#!/bin/bash
# Rebuilds the private test database (never the live one) from the migrations
DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres
psql -q $DB -c "select cron.unschedule(jobid) from cron.job" >/dev/null 2>&1
psql -q -v ON_ERROR_STOP=1 $DB -c "set client_min_messages=error; drop schema if exists private cascade; do \$\$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' loop execute format('drop table public.%I cascade', t); end loop; for t in select p.oid::regprocedure::text from pg_proc p where pronamespace='public'::regnamespace loop execute 'drop function '||t||' cascade'; end loop; for t in select policyname from pg_policies where schemaname='storage' loop execute format('drop policy %I on storage.objects', t); end loop; end \$\$; select set_config('storage.allow_delete_query','true',false); delete from storage.objects; delete from storage.buckets; delete from auth.users;" >/dev/null || exit 1
for f in supabase/migrations/*.sql; do psql -q -1 -v ON_ERROR_STOP=1 $DB -f $f >/dev/null || { echo "FAILED $f"; exit 1; }; done
psql -q $DB -c "insert into private.secrets values ('admin_setup', encode(extensions.digest('TESTADMIN1','sha256'),'hex')) on conflict (name) do update set value = excluded.value; update private.secrets set value = repeat('ab', 32) where name = 'pin_pepper'; notify pgrst, 'reload schema'"
# The running login function remembers this key, so it stays the same for every rebuild of the test database
echo "test database ready"
