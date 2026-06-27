
-- =========================================================
-- NEXUS UPGRADE — tabelas internas (aditivas)
-- =========================================================

-- Helper: trigger updated_at
CREATE OR REPLACE FUNCTION public.nexus_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------- nexus_missions ----------
CREATE TABLE public.nexus_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  objective TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  plan JSONB NOT NULL DEFAULT '[]'::jsonb,
  result JSONB,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_missions TO authenticated;
GRANT ALL ON public.nexus_missions TO service_role;
ALTER TABLE public.nexus_missions ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_missions_admin_all ON public.nexus_missions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_missions_updated
  BEFORE UPDATE ON public.nexus_missions
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_mission_steps ----------
CREATE TABLE public.nexus_mission_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL REFERENCES public.nexus_missions(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL,
  tool TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  input JSONB,
  output JSONB,
  error TEXT,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_mission_steps TO authenticated;
GRANT ALL ON public.nexus_mission_steps TO service_role;
ALTER TABLE public.nexus_mission_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_mission_steps_admin_all ON public.nexus_mission_steps
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_mission_steps_updated
  BEFORE UPDATE ON public.nexus_mission_steps
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_tools ----------
CREATE TABLE public.nexus_tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'design',
  preferred_browser TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  plugin_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_tools TO authenticated;
GRANT ALL ON public.nexus_tools TO service_role;
ALTER TABLE public.nexus_tools ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_tools_admin_all ON public.nexus_tools
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_tools_updated
  BEFORE UPDATE ON public.nexus_tools
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_browsers ----------
CREATE TABLE public.nexus_browsers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  engine TEXT NOT NULL,
  user_agent TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_browsers TO authenticated;
GRANT ALL ON public.nexus_browsers TO service_role;
ALTER TABLE public.nexus_browsers ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_browsers_admin_all ON public.nexus_browsers
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_browsers_updated
  BEFORE UPDATE ON public.nexus_browsers
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_sessions ----------
CREATE TABLE public.nexus_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool TEXT NOT NULL,
  profile TEXT NOT NULL DEFAULT 'default',
  cookies JSONB,
  storage JSONB,
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_sessions TO authenticated;
GRANT ALL ON public.nexus_sessions TO service_role;
ALTER TABLE public.nexus_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_sessions_admin_all ON public.nexus_sessions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_sessions_updated
  BEFORE UPDATE ON public.nexus_sessions
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_references ----------
CREATE TABLE public.nexus_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID REFERENCES public.nexus_missions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_references TO authenticated;
GRANT ALL ON public.nexus_references TO service_role;
ALTER TABLE public.nexus_references ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_references_admin_all ON public.nexus_references
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- ---------- nexus_learning ----------
CREATE TABLE public.nexus_learning (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool TEXT NOT NULL,
  mission_type TEXT,
  success BOOLEAN NOT NULL DEFAULT false,
  duration_ms INTEGER,
  quality NUMERIC,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_learning TO authenticated;
GRANT ALL ON public.nexus_learning TO service_role;
ALTER TABLE public.nexus_learning ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_learning_admin_all ON public.nexus_learning
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- ---------- nexus_plugins ----------
CREATE TABLE public.nexus_plugins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '0.0.0',
  manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_plugins TO authenticated;
GRANT ALL ON public.nexus_plugins TO service_role;
ALTER TABLE public.nexus_plugins ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_plugins_admin_all ON public.nexus_plugins
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_plugins_updated
  BEFORE UPDATE ON public.nexus_plugins
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_cache ----------
CREATE TABLE public.nexus_cache (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_cache TO authenticated;
GRANT ALL ON public.nexus_cache TO service_role;
ALTER TABLE public.nexus_cache ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_cache_admin_all ON public.nexus_cache
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- ---------- nexus_downloads ----------
CREATE TABLE public.nexus_downloads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID REFERENCES public.nexus_missions(id) ON DELETE SET NULL,
  url TEXT NOT NULL,
  filename TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  bytes BIGINT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_downloads TO authenticated;
GRANT ALL ON public.nexus_downloads TO service_role;
ALTER TABLE public.nexus_downloads ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_downloads_admin_all ON public.nexus_downloads
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_downloads_updated
  BEFORE UPDATE ON public.nexus_downloads
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_uploads ----------
CREATE TABLE public.nexus_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID REFERENCES public.nexus_missions(id) ON DELETE SET NULL,
  target TEXT NOT NULL,
  filename TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  bytes BIGINT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_uploads TO authenticated;
GRANT ALL ON public.nexus_uploads TO service_role;
ALTER TABLE public.nexus_uploads ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_uploads_admin_all ON public.nexus_uploads
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER trg_nexus_uploads_updated
  BEFORE UPDATE ON public.nexus_uploads
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

-- ---------- nexus_vision_observations ----------
CREATE TABLE public.nexus_vision_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID REFERENCES public.nexus_missions(id) ON DELETE CASCADE,
  class TEXT NOT NULL,
  confidence NUMERIC NOT NULL DEFAULT 0,
  url TEXT,
  screenshot_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_vision_observations TO authenticated;
GRANT ALL ON public.nexus_vision_observations TO service_role;
ALTER TABLE public.nexus_vision_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY nexus_vision_observations_admin_all ON public.nexus_vision_observations
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Indexes úteis
CREATE INDEX idx_nexus_mission_steps_mission ON public.nexus_mission_steps(mission_id);
CREATE INDEX idx_nexus_references_mission ON public.nexus_references(mission_id);
CREATE INDEX idx_nexus_learning_tool ON public.nexus_learning(tool);
CREATE INDEX idx_nexus_cache_expires ON public.nexus_cache(expires_at);
CREATE INDEX idx_nexus_vision_mission ON public.nexus_vision_observations(mission_id);
