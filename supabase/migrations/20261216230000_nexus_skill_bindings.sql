-- Nexus v3.1: liga cada skill a uma especialidade, um modelo GRATUITO e ferramentas.
-- Só adição: não altera nenhuma tabela existente. Pode rodar mais de uma vez.
CREATE TABLE IF NOT EXISTS public.nexus_skill_bindings (
  skill_slug TEXT PRIMARY KEY,
  specialty TEXT,
  provider_slug TEXT,
  model_id TEXT,
  tools TEXT[] NOT NULL DEFAULT '{}',
  requirements TEXT,
  limitations TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_skill_bindings TO authenticated;
GRANT ALL ON public.nexus_skill_bindings TO service_role;
ALTER TABLE public.nexus_skill_bindings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "skill_bindings_admin_all" ON public.nexus_skill_bindings;
CREATE POLICY "skill_bindings_admin_all" ON public.nexus_skill_bindings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
