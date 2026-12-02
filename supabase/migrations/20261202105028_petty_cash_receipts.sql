-- Receipts remain private to their owner and the two accounting roles.
create table public.petty_cash_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  employee_name text not null,
  expense_date date not null,
  amount_agorot integer not null check (amount_agorot between 1 and 999999999),
  description text not null check (length(btrim(description)) between 1 and 500),
  file_path text not null unique,
  original_name text not null check (length(original_name) between 1 and 255),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  status text not null default 'pending' check (status in ('pending', 'reimbursed')),
  reimbursed_at timestamptz,
  reimbursed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'pending' and reimbursed_at is null and reimbursed_by is null)
    or (status = 'reimbursed' and reimbursed_at is not null and reimbursed_by is not null)),
  check (split_part(file_path, '/', 1) = user_id::text and split_part(file_path, '/', 2) = id::text)
);
create index petty_cash_owner_month on public.petty_cash_receipts (user_id, expense_date, id);
create index petty_cash_month on public.petty_cash_receipts (expense_date, id);
create index petty_cash_reimbursed_by on public.petty_cash_receipts (reimbursed_by) where reimbursed_by is not null;
alter table public.petty_cash_receipts enable row level security;
revoke all on public.petty_cash_receipts from anon, authenticated;
grant select, delete on public.petty_cash_receipts to authenticated;
grant insert (id, user_id, expense_date, amount_agorot, description, file_path, original_name, content_type)
  on public.petty_cash_receipts to authenticated;
grant update (expense_date, amount_agorot, description, status) on public.petty_cash_receipts to authenticated;
grant all on public.petty_cash_receipts to service_role;

create policy petty_cash_read on public.petty_cash_receipts for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and (p.role in ('accounting', 'accounting_main') or (p.role in ('field_worker', 'drafter', 'manager', 'admin') and user_id = p.id))));
create policy petty_cash_insert on public.petty_cash_receipts for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and p.role in ('field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main')));
create policy petty_cash_update on public.petty_cash_receipts for update to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and (p.role in ('accounting', 'accounting_main') or (p.role in ('field_worker', 'drafter', 'manager', 'admin') and user_id = p.id and status = 'pending'))))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and (p.role in ('accounting', 'accounting_main') or (p.role in ('field_worker', 'drafter', 'manager', 'admin') and user_id = p.id and status = 'pending'))));
create policy petty_cash_delete on public.petty_cash_receipts for delete to authenticated
using (user_id = (select auth.uid()) and status = 'pending' and exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and p.role in ('field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main')));

-- Invoker trigger: no elevation and no browser-supplied employee names or payment dates.
create or replace function private.guard_petty_cash_receipt()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare actor_role text;
begin
  select role into actor_role from public.profiles where id = auth.uid();
  if auth.uid() is null or actor_role not in ('field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main') or actor_role is null then
    raise exception 'petty_cash_forbidden' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.user_id <> auth.uid() or new.status <> 'pending' or new.reimbursed_at is not null or new.reimbursed_by is not null then
      raise exception 'petty_cash_forbidden' using errcode = '42501';
    end if;
    select full_name into new.employee_name from public.profiles where id = auth.uid();
    if not exists (select 1 from storage.objects where bucket_id = 'petty-cash-receipts' and name = new.file_path) then
      raise exception 'petty_cash_file_required' using errcode = '23514';
    end if;
  else
    if (new.id, new.user_id, new.employee_name, new.file_path, new.original_name, new.content_type, new.created_at)
      is distinct from (old.id, old.user_id, old.employee_name, old.file_path, old.original_name, old.content_type, old.created_at) then
      raise exception 'petty_cash_immutable' using errcode = '42501';
    end if;
    if (new.expense_date, new.amount_agorot, new.description) is distinct from (old.expense_date, old.amount_agorot, old.description)
      and (old.user_id <> auth.uid() or old.status <> 'pending') then
      raise exception 'petty_cash_locked' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if actor_role not in ('accounting', 'accounting_main') then
        raise exception 'petty_cash_forbidden' using errcode = '42501';
      end if;
      new.reimbursed_at := case when new.status = 'reimbursed' then now() else null end;
      new.reimbursed_by := case when new.status = 'reimbursed' then auth.uid() else null end;
    else
      new.reimbursed_at := old.reimbursed_at;
      new.reimbursed_by := old.reimbursed_by;
    end if;
  end if;
  if new.expense_date > (now() at time zone 'Asia/Jerusalem')::date then
    raise exception 'petty_cash_future_date' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.guard_petty_cash_receipt() from public, anon, authenticated;
create trigger guard_petty_cash_receipt before insert or update on public.petty_cash_receipts
for each row execute function private.guard_petty_cash_receipt();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('petty-cash-receipts', 'petty-cash-receipts', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy petty_cash_file_read on storage.objects for select to authenticated
using (bucket_id = 'petty-cash-receipts' and exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and (p.role in ('accounting', 'accounting_main') or (p.role in ('field_worker', 'drafter', 'manager', 'admin')
    and (storage.foldername(name))[1] = p.id::text))));
create policy petty_cash_file_insert on storage.objects for insert to authenticated
with check (bucket_id = 'petty-cash-receipts' and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 2
  and exists (select 1 from public.profiles p where p.id = (select auth.uid())
    and p.role in ('field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main')));
-- No UPDATE policy: existing files cannot be overwritten. Deletion is only for unlinked own uploads.
create policy petty_cash_file_cleanup on storage.objects for delete to authenticated
using (bucket_id = 'petty-cash-receipts' and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (select 1 from public.petty_cash_receipts r where r.file_path = name)
  and exists (select 1 from public.profiles p where p.id = (select auth.uid())
    and p.role in ('field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main')));
