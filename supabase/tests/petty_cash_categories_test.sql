-- Run inside a transaction; all test metadata and receipts are rolled back.
select set_config('petty.category_worker', (select id::text from public.profiles where role='field_worker' limit 1), true);
select set_config('petty.category_id', gen_random_uuid()::text, true);
select set_config('petty.category_path', current_setting('petty.category_worker') || '/' || current_setting('petty.category_id') || '/receipt.pdf', true);
insert into storage.objects(bucket_id,name) values('petty-cash-receipts',current_setting('petty.category_path'));
select set_config('request.jwt.claim.sub',current_setting('petty.category_worker'),true);
set local role authenticated;
insert into public.petty_cash_receipts(id,user_id,expense_date,amount_agorot,description,category,file_path,original_name,content_type)
values(current_setting('petty.category_id')::uuid,current_setting('petty.category_worker')::uuid,'2026-01-01',1234,'Category integration fixture','parking',current_setting('petty.category_path'),'receipt.pdf','application/pdf');
do $$ begin
  update public.petty_cash_receipts set category='office' where id=current_setting('petty.category_id')::uuid;
  if not exists(select 1 from public.petty_cash_receipts where id=current_setting('petty.category_id')::uuid and category='office') then raise exception 'Owner category update failed'; end if;
  begin
    update public.petty_cash_receipts set category='invalid' where id=current_setting('petty.category_id')::uuid;
    raise exception 'Invalid category accepted';
  exception when check_violation then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select id::text from public.profiles where role='accounting' limit 1),true);
set local role authenticated;
do $$ begin
  begin
    update public.petty_cash_receipts set category='travel' where id=current_setting('petty.category_id')::uuid;
    raise exception 'Accounting modified another employee category';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.petty_cash_viewers limit 1),true);
set local role authenticated;
do $$ declare changed integer; begin
  update public.petty_cash_receipts set category='travel' where id=current_setting('petty.category_id')::uuid;
  get diagnostics changed=row_count;
  if changed<>0 then raise exception 'Read-only viewer changed employee category'; end if;
end $$;
reset role;
select 'Category persistence, validation, accounting and read-only access passed.' as result;
