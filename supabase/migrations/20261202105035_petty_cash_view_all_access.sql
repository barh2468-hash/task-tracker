-- Explicit read-only access for the requesting account; other admins keep personal access.
create table public.petty_cash_viewers (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.petty_cash_viewers enable row level security;
revoke all on public.petty_cash_viewers from public, anon, authenticated;
grant select on public.petty_cash_viewers to authenticated;
grant all on public.petty_cash_viewers to service_role;
create policy petty_cash_viewers_read_own on public.petty_cash_viewers for select to authenticated
using (user_id = (select auth.uid()));

insert into public.petty_cash_viewers (user_id)
select id from public.profiles where lower(email) = 'bar@maya-tm.com' and role = 'admin';
do $$ begin
  if (select count(*) from public.petty_cash_viewers) <> 1 then
    raise exception 'The verified requesting account must exist before rollout';
  end if;
end $$;

create policy petty_cash_authorized_viewer_read on public.petty_cash_receipts for select to authenticated
using (exists (select 1 from public.petty_cash_viewers v join public.profiles p on p.id = v.user_id
  where v.user_id = (select auth.uid()) and p.role in ('admin','manager','field_worker','drafter')));
create policy petty_cash_authorized_viewer_file_read on storage.objects for select to authenticated
using (bucket_id = 'petty-cash-receipts' and exists (
  select 1 from public.petty_cash_viewers v join public.profiles p on p.id = v.user_id
  where v.user_id = (select auth.uid()) and p.role in ('admin','manager','field_worker','drafter')
));
