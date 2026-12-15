create table public.project_permit_push_queue (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','sending','sent','skipped','failed','expired')),
  attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  finished_at timestamptz,
  provider_status integer,
  unique (notification_id, subscription_id)
);
create index project_permit_push_pending on public.project_permit_push_queue(available_at) where status = 'queued';
create index project_permit_push_sending on public.project_permit_push_queue(available_at) where status = 'sending';
alter table public.project_permit_push_queue enable row level security;
revoke all on public.project_permit_push_queue from public, anon, authenticated;
grant select, update on public.project_permit_push_queue to service_role;

create function public.queue_project_permit_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.project_permit_push_queue(notification_id, subscription_id)
  select new.id, subscription.id
  from public.push_subscriptions subscription
  where subscription.user_id = new.recipient_id
  on conflict (notification_id, subscription_id) do nothing;
  return new;
end;
$$;
revoke all on function public.queue_project_permit_push() from public, anon, authenticated;
create trigger queue_project_permit_push
after insert on public.notifications for each row
when (new.type = 'project_permit_received' and new.delivery_enabled is true)
execute function public.queue_project_permit_push();

create function public.claim_project_permit_push()
returns table(id uuid, notification_id uuid, subscription_id uuid, endpoint text, p256dh text, auth text,
  project_id uuid, project_name text, company text, language text, attempts smallint)
language sql security definer set search_path = ''
as $$
  with unconfirmed as (
    -- A job interrupted after handing off to a provider must not ring twice.
    update public.project_permit_push_queue queue
    set status = 'failed', finished_at = now()
    where queue.status = 'sending' and queue.available_at <= now()
  ), candidates as (
    select q.id, n.id as notice, s.id as device, s.endpoint, s.p256dh, s.auth, p.id as project,
      n.title, n.body,
      case lower(split_part(coalesce(u.raw_user_meta_data->>'language',u.raw_user_meta_data->>'locale',''), '-', 1))
        when 'en' then 'en' when 'el' then 'el' else 'he' end as language,
      p.is_archived is not true and n.delivery_enabled and s.user_id = n.recipient_id
        and u.deleted_at is null and coalesce(u.banned_until, '-infinity') <= now()
        and not exists (select 1 from public.notification_preferences pref
          where pref.user_id = n.recipient_id and pref.category = 'documents' and not pref.enabled)
        and (profile.role in ('manager','admin') or (profile.role in ('field_worker','drafter')
          and (p.assigned_to = n.recipient_id or exists (select 1 from public.project_workers pw
            where pw.project_id = p.id and pw.worker_id = n.recipient_id)))) as eligible
    from public.project_permit_push_queue q
    join public.notifications n on n.id = q.notification_id
    join public.push_subscriptions s on s.id = q.subscription_id
    join public.projects p on p.id = n.project_id
    join public.profiles profile on profile.id = n.recipient_id
    join auth.users u on u.id = n.recipient_id
    where q.status = 'queued' and q.available_at <= now()
    order by q.available_at, q.id
    limit 30
    for update of q skip locked
  ), claimed as (
    update public.project_permit_push_queue queue
    set status = case when candidates.eligible and queue.created_at >= now() - interval '1 hour' then 'sending' else 'skipped' end,
      attempts = queue.attempts + 1,
      available_at = now() + interval '3 minutes',
      finished_at = case when candidates.eligible and queue.created_at >= now() - interval '1 hour' then null else now() end
    from candidates where queue.id = candidates.id
    returning queue.id, candidates.notice, candidates.device, candidates.endpoint, candidates.p256dh, candidates.auth,
      candidates.project, candidates.title, candidates.body, candidates.language, queue.attempts, queue.status
  )
  select c.id, c.notice, c.device, c.endpoint, c.p256dh, c.auth, c.project, c.title, c.body, c.language, c.attempts
  from claimed c where c.status = 'sending';
$$;
revoke all on function public.claim_project_permit_push() from public, anon, authenticated;
grant execute on function public.claim_project_permit_push() to service_role;
