-- Finance is a separate workspace, with no access to operational/accounting data.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'manager', 'field_worker', 'drafter', 'accounting', 'accounting_main', 'demo', 'finance_collections'));

-- The private predicate reads only the caller's server-managed profile role.
-- Definer rights avoid recursively evaluating profiles RLS.
create or replace function private.is_finance_collections()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'finance_collections'
  );
$$;
revoke all on function private.is_finance_collections() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_finance_collections() to authenticated;

-- Restrictive policies intersect existing staff policies. Other roles keep
-- their existing access. Future finance tables must define their own policies.
do $$
declare target record;
begin
  for target in
    select n.nspname, c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and c.relrowsecurity
      and ((n.nspname = 'public' and c.relname <> 'profiles')
        or (n.nspname = 'storage' and c.relname = 'objects'))
  loop
    execute format(
      'create policy finance_workspace_only on %I.%I as restrictive for all to authenticated using (not (select private.is_finance_collections())) with check (not (select private.is_finance_collections()))',
      target.nspname, target.relname
    );
  end loop;
end;
$$;

create policy finance_own_profile_only on public.profiles
as restrictive for select to authenticated
using (not (select private.is_finance_collections()) or id = (select auth.uid()));
