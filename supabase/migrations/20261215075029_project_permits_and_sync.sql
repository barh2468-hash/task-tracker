create table public.project_permit_companies (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  unique (project_id, name)
);

create table public.project_permit_files (
  id bigint generated always as identity primary key,
  project_id uuid not null,
  company text not null,
  source_path text not null,
  file_name text not null check (char_length(file_name) between 5 and 255 and lower(right(file_name, 4)) = '.pdf'),
  file_path text not null unique,
  file_size bigint not null check (file_size between 1 and 20971520),
  foreign key (project_id, company) references public.project_permit_companies(project_id, name) on delete cascade,
  unique (project_id, source_path),
  check (starts_with(source_path, company || '/') and right(source_path, char_length(file_name) + 1) = '/' || file_name),
  check (file_path ~ ('^' || project_id::text || '/[a-f0-9]{64}-[a-f0-9]{64}\.pdf$'))
);

alter table public.project_permit_companies enable row level security;
alter table public.project_permit_files enable row level security;

create function public.can_read_project_permits(target_project_id uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects project
    where project.id = target_project_id
      and project.is_archived is not true
      and (
        public.is_manager() or project.assigned_to = (select auth.uid())
        or exists (
          select 1 from public.project_workers worker
          where worker.project_id = project.id and worker.worker_id = (select auth.uid())
        )
      )
  );
$$;

revoke all on function public.can_read_project_permits(uuid) from public, anon;
grant execute on function public.can_read_project_permits(uuid) to authenticated;
revoke all on public.project_permit_companies, public.project_permit_files from anon, authenticated;
grant select on public.project_permit_companies, public.project_permit_files to authenticated;

create policy "project team reads permit companies" on public.project_permit_companies
  for select to authenticated using (public.can_read_project_permits(project_id));
create policy "project team reads permit files" on public.project_permit_files
  for select to authenticated using (public.can_read_project_permits(project_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-permits', 'project-permits', false, 20971520, array['application/pdf']);

create policy "project team reads stored permits" on storage.objects
  for select to authenticated using (
    bucket_id = 'project-permits'
    and exists (select 1 from public.project_permit_files permit where permit.file_path = name)
  );

-- Only the on-premises worker can publish automatically. Its token is scoped
-- to this workflow and only a SHA-256 digest is stored on the server.
create table public.project_permit_sync_tokens (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create table public.project_permit_sync_baselines (
  project_id uuid primary key references public.projects(id) on delete cascade,
  completed_at timestamptz not null default now()
);
create table public.project_permit_email_queue (
  id uuid primary key default gen_random_uuid(),
  permit_id bigint not null references public.project_permit_files(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  project_name text not null,
  company text not null,
  file_name text not null,
  language text not null check (language in ('he','en','el')),
  attempts smallint not null default 0,
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  unique (permit_id, email)
);
create index project_permit_email_pending on public.project_permit_email_queue(available_at) where sent_at is null;

alter table public.project_permit_sync_tokens enable row level security;
alter table public.project_permit_sync_baselines enable row level security;
alter table public.project_permit_email_queue enable row level security;
revoke all on public.project_permit_sync_tokens, public.project_permit_sync_baselines, public.project_permit_email_queue from public, anon, authenticated;
grant select on public.project_permit_sync_tokens to service_role;
grant select, update on public.project_permit_email_queue to service_role;

alter table public.project_permit_files drop constraint project_permit_files_file_size_check;
alter table public.project_permit_files add constraint project_permit_files_file_size_check check (file_size between 1 and 52428800);
update storage.buckets set file_size_limit = 52428800 where id = 'project-permits';

create function public.active_project_permit_orders()
returns table(project_id uuid, order_number text)
language sql stable security definer set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(to_jsonb(p)->>'reference_number'), ''), (
    select number[1]
    from regexp_matches(p.name, '([0-9]{6,})', 'g') with ordinality as match(number, position)
    where length(number[1]) = 7
    order by position
    limit 1
  ))
  from public.projects p
  where p.is_archived is not true;
$$;

create function public.publish_project_permit_batch(
  p_project_id uuid,
  p_companies text[],
  p_files jsonb,
  p_complete boolean default false
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  project_name text;
  notifications_on boolean;
  entry record;
  new_permit_id bigint;
  published integer := 0;
begin
  -- Serialize baseline and publication with any change to this project's archive status.
  select p.name into project_name from public.projects p
  where p.id = p_project_id and p.is_archived is not true
  for update;
  if not found then return -1; end if;

  select exists(select 1 from public.project_permit_sync_baselines where project_id = p_project_id)
  into notifications_on;

  insert into public.project_permit_companies(project_id, name)
  select p_project_id, company_name from unnest(p_companies) company_name
  on conflict (project_id, name) do nothing;

  for entry in select * from jsonb_to_recordset(p_files) as f(company text, source_path text, file_name text, file_path text, file_size bigint)
  loop
    if not exists (
      select 1 from storage.objects object
      where object.bucket_id = 'project-permits' and object.name = entry.file_path
        and object.metadata->>'size' = entry.file_size::text
    ) then
      raise exception 'Permit object is unavailable';
    end if;

    insert into public.project_permit_files(project_id, company, source_path, file_name, file_path, file_size)
    values (p_project_id, entry.company, entry.source_path, entry.file_name, entry.file_path, entry.file_size)
    on conflict (project_id, source_path) do nothing
    returning id into new_permit_id;

    if new_permit_id is null then
      update public.project_permit_files f
      set file_path = entry.file_path, file_size = entry.file_size
      where f.project_id = p_project_id and f.source_path = entry.source_path and f.file_path <> entry.file_path;
    elsif notifications_on then
      with recipients as (
        select users.id, lower(btrim(users.email)) as email,
          case lower(split_part(coalesce(users.raw_user_meta_data->>'language', users.raw_user_meta_data->>'locale', ''), '-', 1))
            when 'en' then 'en' when 'el' then 'el' else 'he' end as language
        from public.profiles profile
        join auth.users users on users.id = profile.id
        where users.deleted_at is null and coalesce(users.banned_until, '-infinity') <= now()
          and (
            profile.role in ('admin', 'manager')
            or (profile.role in ('field_worker', 'drafter') and exists (
              select 1 from public.projects p where p.id = p_project_id
              and (p.assigned_to = profile.id or exists (
                select 1 from public.project_workers team
                where team.project_id = p.id and team.worker_id = profile.id
              ))
            ))
          )
      ), notices as (
        -- For this event title/body carry the original project and company names.
        -- The application renders the localized title and message around these values.
        insert into public.notifications(recipient_id, type, title, body, project_id, delivery_enabled)
        select recipients.id, 'project_permit_received', project_name, entry.company, p_project_id, true
        from recipients
      )
      insert into public.project_permit_email_queue(permit_id, recipient_id, email, project_name, company, file_name, language)
      select distinct on (email) new_permit_id, id, email, project_name, entry.company, entry.file_name, language
      from recipients where email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and email !~ '\.invalid$'
      order by email, id
      on conflict (permit_id, email) do nothing;
    end if;
    published := published + 1;
  end loop;

  if p_complete then
    insert into public.project_permit_sync_baselines(project_id) values (p_project_id)
    on conflict (project_id) do nothing;
  end if;
  return published;
end;
$$;

create function public.claim_project_permit_emails()
returns table(id uuid, email text, project_name text, company text, file_name text, project_id uuid, language text)
language sql security definer set search_path = ''
as $$
  with pending as (
    select queue.id, permit.project_id
    from public.project_permit_email_queue queue
    join public.project_permit_files permit on permit.id = queue.permit_id
    join public.projects p on p.id = permit.project_id
    join public.profiles profile on profile.id = queue.recipient_id
    join auth.users users on users.id = profile.id
    where queue.sent_at is null and queue.available_at <= now() and queue.attempts < 6
      and queue.claimed_at is null
      and p.is_archived is not true and users.deleted_at is null
      and coalesce(users.banned_until, '-infinity') <= now()
      and lower(btrim(users.email)) = queue.email
      and (
        profile.role in ('admin', 'manager') or
        (profile.role in ('field_worker', 'drafter') and (p.assigned_to = profile.id or exists (
          select 1 from public.project_workers team where team.project_id = p.id and team.worker_id = profile.id
        )))
      )
    order by queue.available_at
    limit 15
    for update of queue skip locked
  )
  update public.project_permit_email_queue queue
  set claimed_at = now(), attempts = queue.attempts + 1
  from pending where queue.id = pending.id
  returning queue.id, queue.email, queue.project_name, queue.company, queue.file_name, pending.project_id, queue.language;
$$;

revoke all on function public.active_project_permit_orders(), public.publish_project_permit_batch(uuid, text[], jsonb, boolean), public.claim_project_permit_emails() from public, anon, authenticated;
grant execute on function public.active_project_permit_orders(), public.publish_project_permit_batch(uuid, text[], jsonb, boolean), public.claim_project_permit_emails() to service_role;
