-- Nullable for existing receipts and older clients; the current form requires a category.
alter table public.petty_cash_receipts add column category text check (category in ('phone','meals','office','work','equipment','donation','parking','travel','vehicle','postage','truck','maintenance','clothing','gifts','software'));
grant insert (category), update (category) on public.petty_cash_receipts to authenticated;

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
    if (new.expense_date, new.amount_agorot, new.description, new.category) is distinct from (old.expense_date, old.amount_agorot, old.description, old.category)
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
