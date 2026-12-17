-- Nexus v3: IA (catálogo de modelos + especialidades), OmniRoute e Security Lab.
-- Só ADIÇÕES: nenhuma tabela, coluna ou dado existente é alterado ou apagado. Pode rodar mais de uma vez.

-- 1) Catálogo de modelos descobertos nos provedores
CREATE TABLE IF NOT EXISTS public.nexus_model_catalog (
  provider_slug TEXT NOT NULL,
  model_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  context INTEGER,
  caps JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified JSONB NOT NULL DEFAULT '{}'::jsonb,
  free BOOLEAN,
  pricing JSONB,
  status TEXT NOT NULL DEFAULT 'disponivel',
  last_seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_slug, model_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_model_catalog TO authenticated;
GRANT ALL ON public.nexus_model_catalog TO service_role;
ALTER TABLE public.nexus_model_catalog ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "model_catalog_admin_all" ON public.nexus_model_catalog;
CREATE POLICY "model_catalog_admin_all" ON public.nexus_model_catalog FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 2) Provedor/modelo escolhido por especialidade (com até 2 alternativas)
CREATE TABLE IF NOT EXISTS public.nexus_specialty_routes (
  specialty TEXT PRIMARY KEY,
  provider_slug TEXT NOT NULL,
  model_id TEXT NOT NULL,
  fallbacks JSONB NOT NULL DEFAULT '[]'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_specialty_routes TO authenticated;
GRANT ALL ON public.nexus_specialty_routes TO service_role;
ALTER TABLE public.nexus_specialty_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "specialty_routes_admin_all" ON public.nexus_specialty_routes;
CREATE POLICY "specialty_routes_admin_all" ON public.nexus_specialty_routes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 3) Security Lab: auditorias (leve) e pentests (Strix)
CREATE TABLE IF NOT EXISTS public.nexus_security_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'leve' CHECK (kind IN ('leve', 'strix')),
  source TEXT NOT NULL DEFAULT 'zip',
  target TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'concluido',
  findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  previous_id UUID REFERENCES public.nexus_security_audits(id) ON DELETE SET NULL,
  strix_status TEXT,
  strix_mode TEXT,
  strix_report TEXT,
  strix_log TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS nexus_security_audits_created_idx
  ON public.nexus_security_audits (created_at DESC);
CREATE INDEX IF NOT EXISTS nexus_security_audits_strix_queue_idx
  ON public.nexus_security_audits (kind, strix_status, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_security_audits TO authenticated;
GRANT ALL ON public.nexus_security_audits TO service_role;
ALTER TABLE public.nexus_security_audits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "security_audits_admin_all" ON public.nexus_security_audits;
CREATE POLICY "security_audits_admin_all" ON public.nexus_security_audits FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4) OmniRoute como provedor (DESLIGADO até você configurar NEXUS_AI_BASE_URL e NEXUS_AI_API_KEY)
INSERT INTO public.providers (slug, name, secret_name, base_url, default_model, enabled, status, queue_position, notes)
SELECT 'omniroute', 'OmniRoute', 'NEXUS_AI_API_KEY', 'https://configure-NEXUS_AI_BASE_URL/v1', NULL,
       false, 'disabled', COALESCE((SELECT MAX(queue_position) FROM public.providers), 0) + 1,
       'Gateway self-hosted. Endereço em NEXUS_AI_BASE_URL. Só modelos gratuitos.'
WHERE NOT EXISTS (SELECT 1 FROM public.providers WHERE slug = 'omniroute');
