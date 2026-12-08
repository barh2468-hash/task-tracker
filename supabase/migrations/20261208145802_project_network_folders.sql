-- Private links attached only to projects that already exist.
create table public.project_network_folders (
  project_id uuid primary key references public.projects(id) on delete cascade,
  order_number text not null check (order_number ~ '^[0-9]{7}$'),
  folder_path text not null check (length(folder_path) between 5 and 32767),
  updated_at timestamptz not null default now()
);

alter table public.project_network_folders enable row level security;
revoke all on public.project_network_folders from public, anon, authenticated;
grant select on public.project_network_folders to authenticated;
grant all on public.project_network_folders to service_role;

create policy project_network_folders_manager_read
  on public.project_network_folders for select to authenticated
  using ((select public.is_manager()));

comment on table public.project_network_folders is
  'Manager/admin-only network folder paths. Import matches existing projects only; no project creation.';
