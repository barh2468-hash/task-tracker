-- All operational definer RPCs already call this shared guard.
create or replace function private.require_staff()
returns boolean
language plpgsql stable
set search_path = ''
as $$
begin
  if private.is_demo() then
    raise insufficient_privilege using message = 'Demo accounts have read-only showcase access';
  end if;
  if private.is_finance_collections() then
    raise insufficient_privilege using message = 'finance.accessDenied';
  end if;
  return true;
end;
$$;
revoke all on function private.require_staff() from public, anon;
grant execute on function private.require_staff() to authenticated, service_role;
