-- Finance data is available only through the role-checked Edge Function.
create table public.finance_workspaces (
  owner_id uuid primary key references public.profiles(id),
  data jsonb not null default '{"version":1,"records":[],"documents":[],"imports":[]}'::jsonb,
  revision bigint not null default 0,
  lock_token uuid, lock_until timestamptz,
  updated_at timestamptz not null default now(),
  check(jsonb_typeof(data)='object')
);
create table public.finance_mailbox_connections (
  owner_id uuid primary key references public.finance_workspaces(owner_id),
  mailbox text not null check(mailbox='accounts@maya-tm.com'),
  enabled boolean not null default false,
  drafts_enabled boolean not null default true,
  language text not null default 'he' check(language in ('he','en','el')),
  config_version uuid not null default gen_random_uuid(),
  refresh_cipher text, mailbox_object_id text, cursor_url text,
  scan_since timestamptz not null default '2026-01-01T00:00:00+02:00',
  scan_until timestamptz, last_sync_at timestamptz, connected_at timestamptz,
  last_error text
);
create table public.finance_oauth_states (
  state_hash text primary key,
  owner_id uuid not null references public.finance_mailbox_connections(owner_id) on delete cascade,
  config_version uuid not null, verifier_cipher text not null,
  return_origin text not null, expires_at timestamptz not null
);
create table public.finance_processed_messages (
  owner_id uuid not null references public.finance_workspaces(owner_id),
  message_key text not null, processed_at timestamptz not null default now(),
  primary key(owner_id,message_key)
);
create table public.finance_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.finance_workspaces(owner_id),
  record_id uuid not null, scheduled_on date not null,
  status text not null default 'creating' check(status in ('creating','draft','sending','sent','unknown','missing','cancelled','paid')),
  graph_id text, web_link text, etag text, subject text not null default '',
  body text not null default '', recipients jsonb not null default '{}',
  amount bigint not null check(amount>0), last_error text,
  created_at timestamptz not null default now(), sent_at timestamptz,
  unique(owner_id,record_id,scheduled_on)
);
create unique index finance_one_active_draft on public.finance_drafts(owner_id,record_id)
  where status in ('creating','draft','sending','unknown');
create index finance_drafts_owner on public.finance_drafts(owner_id,created_at desc);
do $$ declare name text; begin
  foreach name in array array['finance_workspaces','finance_mailbox_connections','finance_oauth_states','finance_processed_messages','finance_drafts'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from anon,authenticated',name);
    execute format('grant all on public.%I to service_role',name);
    execute format('create policy finance_server_only on public.%I for all to service_role using(true) with check(true)',name);
  end loop;
end $$;
create function public.claim_finance_workspace(p_owner uuid,p_lock uuid)
returns setof public.finance_workspaces language sql set search_path='' as $$
  update public.finance_workspaces set lock_token=p_lock,lock_until=now()+interval '110 seconds'
  where owner_id=p_owner and (lock_until is null or lock_until<now()) returning *;
$$;
create function public.commit_finance_workspace(p_owner uuid,p_lock uuid,p_revision bigint,p_data jsonb)
returns setof public.finance_workspaces language sql set search_path='' as $$
  update public.finance_workspaces set data=p_data,revision=revision+1,updated_at=now()
  where owner_id=p_owner and lock_token=p_lock and lock_until>now() and revision=p_revision
  returning *;
$$;
revoke all on function public.claim_finance_workspace(uuid,uuid) from public,anon,authenticated;
revoke all on function public.commit_finance_workspace(uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.claim_finance_workspace(uuid,uuid) to service_role;
grant execute on function public.commit_finance_workspace(uuid,uuid,bigint,jsonb) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('finance-accounts','finance-accounts',false,10000000,array['application/pdf'])
on conflict(id) do nothing;
select cron.schedule('finance-mailbox-worker','*/5 * * * *',$job$
  select net.http_post(
    url:='https://qopsdkmzvncamjrxjwni.supabase.co/functions/v1/finance-microsoft',
    headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='maya_cron_secret' limit 1)),
    body:='{"action":"run"}'::jsonb,timeout_milliseconds:=60000
  ) where exists(select 1 from public.finance_mailbox_connections where enabled);
$job$);
