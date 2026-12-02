-- Run in a transaction after the migration; all fixtures must be rolled back.
-- Storage API normally sets this transaction-local flag. Only fixture metadata is
-- targeted here; every statement is rolled back and no stored file bytes are touched.
select set_config('storage.allow_delete_query', 'true', true);
select set_config('petty.worker', (select id::text from public.profiles where role = 'field_worker' order by id limit 1), true);
select set_config('petty.other', (select id::text from public.profiles where role = 'field_worker' order by id offset 1 limit 1), true);
select set_config('petty.receipt', gen_random_uuid()::text, true);
select set_config('petty.other_receipt', gen_random_uuid()::text, true);
select set_config('petty.path', current_setting('petty.worker') || '/' || current_setting('petty.receipt') || '/receipt.pdf', true);
select set_config('petty.other_path', current_setting('petty.other') || '/' || current_setting('petty.other_receipt') || '/receipt.pdf', true);
insert into storage.objects (bucket_id, name) values
  ('petty-cash-receipts', current_setting('petty.path')), ('petty-cash-receipts', current_setting('petty.other_path'));

select set_config('request.jwt.claim.sub', current_setting('petty.worker'), true);
set local role authenticated;
insert into public.petty_cash_receipts (id, user_id, expense_date, amount_agorot, description, file_path, original_name, content_type)
values (current_setting('petty.receipt')::uuid, current_setting('petty.worker')::uuid, '2026-01-01', 1029, 'Petty cash RLS fixture', current_setting('petty.path'), 'receipt.pdf', 'application/pdf');
do $$ declare changed integer; begin
  if not exists(select 1 from public.petty_cash_receipts r join public.profiles p on p.id = r.user_id
    where r.id = current_setting('petty.receipt')::uuid and r.employee_name = p.full_name) then raise exception 'Employee name not derived from profile'; end if;
  update public.petty_cash_receipts set amount_agorot = 1234 where id = current_setting('petty.receipt')::uuid;
  update public.petty_cash_receipts set category = 'parking' where id = current_setting('petty.receipt')::uuid;
  if not exists(select 1 from public.petty_cash_receipts where id = current_setting('petty.receipt')::uuid and category = 'parking') then raise exception 'Owner cannot categorize receipt'; end if;
  begin
    update public.petty_cash_receipts set category = 'invalid' where id = current_setting('petty.receipt')::uuid;
    raise exception 'Invalid category accepted';
  exception when check_violation then null; end;
  if not exists(select 1 from public.petty_cash_receipts where id = current_setting('petty.receipt')::uuid and amount_agorot = 1234) then raise exception 'Owner cannot edit pending receipt'; end if;
  begin
    update public.petty_cash_receipts set status = 'reimbursed' where id = current_setting('petty.receipt')::uuid;
    raise exception 'Worker can mark paid';
  exception when insufficient_privilege then null; end;
  begin
    update public.petty_cash_receipts set employee_name = 'Spoofed' where id = current_setting('petty.receipt')::uuid;
    raise exception 'Worker can spoof employee name';
  exception when insufficient_privilege then null; end;
  begin
    update public.petty_cash_receipts set amount_agorot = 0 where id = current_setting('petty.receipt')::uuid;
    raise exception 'Zero amount accepted';
  exception when check_violation then null; end;
  begin
    update public.petty_cash_receipts set expense_date = '2999-01-01' where id = current_setting('petty.receipt')::uuid;
    raise exception 'Future date accepted';
  exception when check_violation then null; end;
  begin
    insert into public.petty_cash_receipts (user_id, expense_date, amount_agorot, description, file_path, original_name, content_type)
    values (current_setting('petty.other')::uuid, '2026-01-01', 1, 'Spoofed owner', current_setting('petty.other_path'), 'r.pdf', 'application/pdf');
    raise exception 'Worker can submit another owner';
  exception when insufficient_privilege then null; end;
  if (select count(*) from storage.objects where bucket_id='petty-cash-receipts' and name = current_setting('petty.other_path')) <> 0 then raise exception 'Other receipt file visible'; end if;
  delete from storage.objects where bucket_id='petty-cash-receipts' and name=current_setting('petty.path');
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Linked receipt file deleted'; end if;
  update storage.objects set metadata = '{"tampered":true}' where bucket_id='petty-cash-receipts' and name=current_setting('petty.path');
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Receipt file overwritten'; end if;
  begin
    insert into storage.objects (bucket_id,name) values ('petty-cash-receipts', current_setting('petty.other')||'/'||gen_random_uuid()::text||'/fake.pdf');
    raise exception 'Upload into another employee folder accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub', current_setting('petty.other'), true);
set local role authenticated;
insert into public.petty_cash_receipts (id, user_id, expense_date, amount_agorot, description, file_path, original_name, content_type)
values (current_setting('petty.other_receipt')::uuid, current_setting('petty.other')::uuid, '2026-01-02', 2000, 'Second RLS fixture', current_setting('petty.other_path'), 'receipt.pdf', 'application/pdf');
do $$ declare changed integer; begin
  if exists(select 1 from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid) then raise exception 'Other employee can read receipt'; end if;
  update public.petty_cash_receipts set amount_agorot=1 where id=current_setting('petty.receipt')::uuid;
  get diagnostics changed=row_count;
  if changed <> 0 then raise exception 'Other employee can edit receipt'; end if;
  delete from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid;
  get diagnostics changed=row_count;
  if changed <> 0 then raise exception 'Other employee can delete receipt'; end if;
end $$;
reset role;

-- Both accounting tiers see both receipts and files, can reimburse, and cannot change another employee's amount.
do $$ declare tier text; actor uuid; changed integer; begin
  foreach tier in array array['accounting', 'accounting_main'] loop
    select id into strict actor from public.profiles where role=tier limit 1;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    execute 'set local role authenticated';
    if (select count(*) from public.petty_cash_receipts where id in (current_setting('petty.receipt')::uuid,current_setting('petty.other_receipt')::uuid))<>2 then raise exception '% cannot see both receipts', tier; end if;
    if (select count(*) from storage.objects where bucket_id='petty-cash-receipts' and name in (current_setting('petty.path'), current_setting('petty.other_path')))<>2 then raise exception '% cannot read both files', tier; end if;
    begin
      update public.petty_cash_receipts set amount_agorot=1 where id=current_setting('petty.receipt')::uuid;
      raise exception 'Accounting can change employee amount';
    exception when insufficient_privilege then null; end;
    update public.petty_cash_receipts set status='reimbursed' where id=current_setting('petty.receipt')::uuid;
    if not exists(select 1 from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid and status='reimbursed' and reimbursed_by=actor and reimbursed_at is not null) then raise exception 'Reimbursement audit fields missing'; end if;
    update public.petty_cash_receipts set status='pending' where id=current_setting('petty.receipt')::uuid;
    if not exists(select 1 from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid and reimbursed_at is null and reimbursed_by is null) then raise exception 'Reopening did not clear reimbursement'; end if;
    execute 'reset role';
  end loop;
end $$;

-- Only explicitly allowlisted staff can read all; they still cannot change another employee's receipt.
do $$ declare role_name text; actor uuid; authorized boolean; changed integer; begin
  foreach role_name in array array['manager','admin','drafter','demo','viewer'] loop
    select id into actor from public.profiles where role=role_name limit 1;
    perform set_config('request.jwt.claim.sub', coalesce(actor,gen_random_uuid())::text, true);
    execute 'set local role authenticated';
    select exists(select 1 from public.petty_cash_viewers where user_id=actor) into authorized;
    if authorized then
      if (select count(*) from public.petty_cash_receipts where id in (current_setting('petty.receipt')::uuid,current_setting('petty.other_receipt')::uuid))<>2 then raise exception 'Authorized viewer cannot see both receipts'; end if;
      if (select count(*) from storage.objects where bucket_id='petty-cash-receipts' and name in (current_setting('petty.path'), current_setting('petty.other_path')))<>2 then raise exception 'Authorized viewer cannot see both files'; end if;
    else
      if exists(select 1 from public.petty_cash_receipts where id in (current_setting('petty.receipt')::uuid,current_setting('petty.other_receipt')::uuid)) then raise exception 'Receipt leaked to %',role_name; end if;
      if exists(select 1 from storage.objects where bucket_id='petty-cash-receipts' and name in (current_setting('petty.path'), current_setting('petty.other_path'))) then raise exception 'File leaked to %', role_name; end if;
    end if;
    update public.petty_cash_receipts set amount_agorot=1 where id=current_setting('petty.receipt')::uuid;
    get diagnostics changed=row_count;
    if changed<>0 then raise exception 'Read-only viewer can edit employee receipt'; end if;
    delete from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid;
    get diagnostics changed=row_count;
    if changed<>0 then raise exception 'Read-only viewer can delete employee receipt'; end if;
    begin
      insert into public.petty_cash_viewers(user_id) values(coalesce(actor,gen_random_uuid()));
      raise exception 'Viewer can self-grant access';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
end $$;

select set_config('request.jwt.claim.sub', (select id::text from public.profiles where role='accounting' limit 1), true);
set local role authenticated;
update public.petty_cash_receipts set status='reimbursed' where id=current_setting('petty.receipt')::uuid;
reset role;
select set_config('request.jwt.claim.sub', current_setting('petty.worker'), true);
set local role authenticated;
do $$ declare changed integer; begin
  update public.petty_cash_receipts set amount_agorot=1 where id=current_setting('petty.receipt')::uuid;
  get diagnostics changed=row_count;
  if changed<>0 then raise exception 'Paid receipt amount changed'; end if;
  delete from public.petty_cash_receipts where id=current_setting('petty.receipt')::uuid;
  get diagnostics changed=row_count;
  if changed<>0 then raise exception 'Paid receipt deleted'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform count(*) from public.petty_cash_receipts;
    raise exception 'Anonymous receipt access allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'Petty cash RLS, file ownership, monetary validation, both accounting roles and payment locks passed.' as result;
