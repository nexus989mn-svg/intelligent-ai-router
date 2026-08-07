CREATE TABLE public.sr_jobs (
  id uuid primary key default gen_random_uuid(),
  prompt text not null,
  task_kind text not null default 'general',
  task_size text not null default 'small',
  status text not null default 'queued',
  model text,
  provider_slug text,
  attempts integer not null default 0,
  fallbacks integer not null default 0,
  latency_ms integer,
  est_tokens integer,
  quality numeric,
  result text,
  error text,
  source text not null default 'panel',
  cached boolean not null default false,
  created_by uuid,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.sr_jobs TO authenticated;
GRANT ALL ON public.sr_jobs TO service_role;
ALTER TABLE public.sr_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sr_jobs_admin_read" ON public.sr_jobs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.sr_model_stats (
  id uuid primary key default gen_random_uuid(),
  model text not null,
  provider_slug text not null,
  task_kind text not null default 'general',
  runs integer not null default 0,
  successes integer not null default 0,
  failures integer not null default 0,
  fallbacks integer not null default 0,
  total_latency_ms bigint not null default 0,
  total_tokens bigint not null default 0,
  avg_quality numeric not null default 0.5,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (model, provider_slug, task_kind)
);
GRANT SELECT ON public.sr_model_stats TO authenticated;
GRANT ALL ON public.sr_model_stats TO service_role;
ALTER TABLE public.sr_model_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sr_model_stats_admin_read" ON public.sr_model_stats FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.sr_cache (
  key text primary key,
  task_kind text not null,
  decision jsonb not null,
  hits integer not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
GRANT SELECT ON public.sr_cache TO authenticated;
GRANT ALL ON public.sr_cache TO service_role;
ALTER TABLE public.sr_cache ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sr_cache_admin_read" ON public.sr_cache FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.sr_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.sr_settings TO authenticated;
GRANT ALL ON public.sr_settings TO service_role;
ALTER TABLE public.sr_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sr_settings_admin_read" ON public.sr_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER sr_jobs_updated_at BEFORE UPDATE ON public.sr_jobs FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
CREATE TRIGGER sr_model_stats_updated_at BEFORE UPDATE ON public.sr_model_stats FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

INSERT INTO public.sr_settings (key, value) VALUES
  ('config', '{"enabled": true, "timeoutMs": 60000, "concurrency": 2, "maxAttempts": 4, "cacheTtlMs": 3600000}'::jsonb);
