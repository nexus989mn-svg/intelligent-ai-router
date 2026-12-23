-- =====================================================================
-- Nexus IA V44 — painel próprio de cada membro (rode DEPOIS do SQL da V42).
-- Aditivo: não apaga nem altera dados existentes.
-- Membros continuam sem acesso às tabelas pelo navegador: o servidor confere o dono em tudo.
-- =====================================================================

-- 1) Registros com dono: cada chamada de IA de membro fica marcada com o usuário (as suas ficam vazias).
ALTER TABLE public.request_logs ADD COLUMN IF NOT EXISTS user_id UUID;
CREATE INDEX IF NOT EXISTS request_logs_user_created_idx ON public.request_logs (user_id, created_at DESC);

-- 2) Fila do membro: ordem e liga/desliga dos provedores DELE (as chaves ficam em nexus_user_secrets).
CREATE TABLE IF NOT EXISTS public.nexus_user_providers (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{0,40}$'),
  enabled BOOLEAN NOT NULL DEFAULT true,
  position INTEGER NOT NULL DEFAULT 100,
  model TEXT CHECK (model IS NULL OR length(model) <= 200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slug)
);
GRANT ALL ON public.nexus_user_providers TO service_role;
REVOKE ALL ON public.nexus_user_providers FROM anon, authenticated;
ALTER TABLE public.nexus_user_providers ENABLE ROW LEVEL SECURITY;

-- 3) Skills do membro: começa com uma cópia das suas e ele pode criar as dele.
CREATE TABLE IF NOT EXISTS public.nexus_member_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,60}$'),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 600),
  category TEXT NOT NULL DEFAULT 'geral' CHECK (length(category) <= 40),
  triggers TEXT[] NOT NULL DEFAULT '{}',
  instructions TEXT NOT NULL CHECK (length(instructions) BETWEEN 1 AND 40000),
  applies_to TEXT[] NOT NULL DEFAULT '{chat}',
  enabled BOOLEAN NOT NULL DEFAULT true,
  origin TEXT NOT NULL DEFAULT 'membro',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, slug)
);
GRANT ALL ON public.nexus_member_skills TO service_role;
REVOKE ALL ON public.nexus_member_skills FROM anon, authenticated;
ALTER TABLE public.nexus_member_skills ENABLE ROW LEVEL SECURITY;

-- Até 200 skills por membro.
CREATE OR REPLACE FUNCTION public.nexus_member_skills_limit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.nexus_member_skills WHERE owner_id = NEW.owner_id) >= 200 THEN
    RAISE EXCEPTION 'Limite de 200 skills por membro.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nexus_member_skills_limit ON public.nexus_member_skills;
CREATE TRIGGER nexus_member_skills_limit BEFORE INSERT ON public.nexus_member_skills
FOR EACH ROW EXECUTE FUNCTION public.nexus_member_skills_limit();

-- 4) Membro: marca quando as skills foram copiadas e a chave de API ficou pronta.
ALTER TABLE public.nexus_members ADD COLUMN IF NOT EXISTS skills_seeded_at TIMESTAMPTZ;
-- As funções agora são as abas do menu (o que foi liberado antes continua valendo).
ALTER TABLE public.nexus_members ALTER COLUMN features SET DEFAULT ARRAY['chat', 'build']::TEXT[];
UPDATE public.nexus_members SET features = array_remove(array_remove(features, 'biblioteca'), 'api')
WHERE features && ARRAY['biblioteca', 'api']::TEXT[];

-- 5) Cofre: a chave de API pronta do membro também fica guardada cifrada (para ele ver no painel).
ALTER TABLE public.nexus_user_secrets DROP CONSTRAINT IF EXISTS nexus_user_secrets_kind_check;
ALTER TABLE public.nexus_user_secrets ADD CONSTRAINT nexus_user_secrets_kind_check CHECK (kind IN ('ai', 'github', 'api'));

-- 6) Segurança: funções de gatilho não precisam ser executadas por ninguém de fora.
REVOKE EXECUTE ON FUNCTION public.nexus_block_uninvited_signup() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.nexus_member_skills_limit() FROM public, anon, authenticated;
