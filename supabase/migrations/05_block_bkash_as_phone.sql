-- A banned person's bKash number is usually also a phone number, so both lists are checked for every number given
do $$ declare d text := pg_get_functiondef('public.svc_check_register(jsonb)'::regprocedure); n text; begin
  n := replace(d, $q$(b.kind = 'phone' and b.value in (p->>'phone', p->>'phone2'))$q$, $q$(b.kind in ('phone','bkash') and b.value in (p->>'phone', p->>'phone2', p->>'bkash'))$q$);
  if n = d then raise exception 'nothing replaced'; end if;
  execute n;
end $$;
