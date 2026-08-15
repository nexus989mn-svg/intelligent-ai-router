CREATE TABLE public.mq_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  prompt text,
  status text not null default 'queued',
  model text,
  provider_slug text,
  attempts int not null default 0,
  fallbacks int not null default 0,
  latency_ms int,
  output_url text,
  output_mime text,
  error text,
  source text default 'panel',
  meta jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
GRANT SELECT ON public.mq_jobs TO authenticated;
GRANT ALL ON public.mq_jobs TO service_role;
ALTER TABLE public.mq_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mq_jobs_admin_read" ON public.mq_jobs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.mq_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.mq_settings TO authenticated;
GRANT ALL ON public.mq_settings TO service_role;
ALTER TABLE public.mq_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mq_settings_admin_read" ON public.mq_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.mq_model_stats (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  model text not null,
  provider_slug text not null,
  runs int not null default 0,
  successes int not null default 0,
  failures int not null default 0,
  total_latency_ms bigint not null default 0,
  updated_at timestamptz not null default now(),
  unique (kind, model, provider_slug)
);
GRANT SELECT ON public.mq_model_stats TO authenticated;
GRANT ALL ON public.mq_model_stats TO service_role;
ALTER TABLE public.mq_model_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mq_model_stats_admin_read" ON public.mq_model_stats FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.mq_voices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  sample_url text not null,
  engine text not null default 'xtts',
  language text not null default 'pt',
  created_by uuid,
  created_at timestamptz not null default now()
);
GRANT SELECT ON public.mq_voices TO authenticated;
GRANT ALL ON public.mq_voices TO service_role;
ALTER TABLE public.mq_voices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mq_voices_admin_read" ON public.mq_voices FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "nexus_media_admin_read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'nexus-media' AND public.has_role(auth.uid(), 'admin'));