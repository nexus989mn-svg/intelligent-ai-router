create table if not exists public.design_jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.executor_companies(id) on delete set null,
  client_ref text,
  conversation_id text,
  kind text not null default 'catalog',
  niche text,
  brief text not null,
  spec jsonb not null default '{}'::jsonb,
  art_direction jsonb,
  refs jsonb not null default '[]'::jsonb,
  status text not null default 'queued',
  priority int not null default 5,
  attempts int not null default 0,
  source text not null default 'panel',
  callback_url text,
  error text,
  created_by uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.design_assets (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.design_jobs(id) on delete cascade,
  label text,
  page int not null default 1,
  kind text not null default 'image',
  url text,
  mime text,
  model text,
  provider_slug text,
  prompt text,
  created_at timestamptz not null default now()
);

create index if not exists design_jobs_queue_idx on public.design_jobs (status, priority, created_at);
create index if not exists design_jobs_company_idx on public.design_jobs (company_id, created_at desc);
create index if not exists design_assets_job_idx on public.design_assets (job_id, page);

grant select, insert, update, delete on public.design_jobs to authenticated;
grant all on public.design_jobs to service_role;
grant select on public.design_assets to authenticated;
grant all on public.design_assets to service_role;

alter table public.design_jobs enable row level security;
alter table public.design_assets enable row level security;

drop policy if exists "admins manage design jobs" on public.design_jobs;
create policy "admins manage design jobs" on public.design_jobs
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "admins read design assets" on public.design_assets;
create policy "admins read design assets" on public.design_assets
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));