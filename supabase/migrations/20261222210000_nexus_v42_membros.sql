-- =====================================================================
-- Nexus IA V42 — 6 usuários: você (admin) + até 5 membros isolados.
-- Aditivo: não apaga nem altera dados existentes.
-- Os membros NÃO acessam tabelas pelo navegador: as regras (RLS) continuam liberando só o admin;
-- o servidor da Nexus confere o acesso de cada membro e filtra pelo dono em toda função.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Membros: quem pode entrar, o que pode usar e quanto das "IAs da casa".
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nexus_members (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  user_id UUID UNIQUE REFERENCES auth.users (id) ON DELETE SET NULL,
  name TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  -- funções liberadas pelo admin (chat, build, api, biblioteca, mesh3d, security_lab, ...)
  features TEXT[] NOT NULL DEFAULT ARRAY['chat', 'build']::TEXT[],
  -- IAs da casa (provedores do admin compartilhados) e limite diário de chamadas
  house_ai BOOLEAN NOT NULL DEFAULT false,
  house_daily_limit INTEGER NOT NULL DEFAULT 200 CHECK (house_daily_limit BETWEEN 0 AND 100000),
  house_used INTEGER NOT NULL DEFAULT 0,
  house_day DATE NOT NULL DEFAULT CURRENT_DATE,
  -- máquina do GitHub do membro ("dono/repositório"; a chave fica em nexus_user_secrets)
  github_repo TEXT CHECK (github_repo IS NULL OR github_repo ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'),
  github_ok_at TIMESTAMPTZ,
  invited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.nexus_members TO service_role;
REVOKE ALL ON public.nexus_members FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_members TO authenticated;
ALTER TABLE public.nexus_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "members_admin_all" ON public.nexus_members;
CREATE POLICY "members_admin_all" ON public.nexus_members FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- No máximo 5 membros (6 com o admin).
CREATE OR REPLACE FUNCTION public.nexus_members_limit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.nexus_members) >= 5 THEN
    RAISE EXCEPTION 'Limite de 5 membros atingido.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nexus_members_limit ON public.nexus_members;
CREATE TRIGGER nexus_members_limit BEFORE INSERT ON public.nexus_members
FOR EACH ROW EXECUTE FUNCTION public.nexus_members_limit();

-- Conta criada (pelo convite) se liga ao cadastro do membro.
CREATE OR REPLACE FUNCTION public.nexus_link_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.nexus_members SET user_id = NEW.id, updated_at = now()
  WHERE email = lower(NEW.email) AND user_id IS NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nexus_link_member ON auth.users;
CREATE TRIGGER nexus_link_member AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.nexus_link_member();

-- ---------------------------------------------------------------------
-- 2) Chaves de cada usuário (IA e GitHub), sempre criptografadas pelo servidor.
--    Ninguém lê pelo navegador: sem política para authenticated/anon.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nexus_user_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('ai', 'github')),
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{0,40}$'),
  cipher TEXT NOT NULL,
  last4 TEXT,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, slug)
);
GRANT ALL ON public.nexus_user_secrets TO service_role;
REVOKE ALL ON public.nexus_user_secrets FROM anon, authenticated;
ALTER TABLE public.nexus_user_secrets ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- 3) Correção de segurança pendente: convidado como admin só vira admin depois de
--    CONFIRMAR o e-mail (antes, bastava criar a conta com o e-mail da lista).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nexus_grant_invited_admin()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nexus_allowed_emails a WHERE a.email = lower(NEW.email) AND a.is_admin
  ) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nexus_grant_invited_admin ON auth.users;
CREATE TRIGGER nexus_grant_invited_admin
AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.nexus_grant_invited_admin();

-- Membro nunca é admin: o e-mail entra na lista de convidados sempre como não-admin.
CREATE OR REPLACE FUNCTION public.nexus_member_never_admin()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.nexus_allowed_emails (email, is_admin, note)
  VALUES (NEW.email, false, 'membro')
  ON CONFLICT (email) DO UPDATE SET is_admin = false, note = 'membro';
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS nexus_member_never_admin ON public.nexus_members;
CREATE TRIGGER nexus_member_never_admin AFTER INSERT ON public.nexus_members
FOR EACH ROW EXECUTE FUNCTION public.nexus_member_never_admin();

REVOKE EXECUTE ON FUNCTION public.nexus_members_limit() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.nexus_link_member() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.nexus_member_never_admin() FROM public, anon, authenticated;

-- Consultas por dono (projetos e conversas dos membros).
CREATE INDEX IF NOT EXISTS mq_jobs_created_by_idx ON public.mq_jobs (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS nexus_conversations_user_idx ON public.nexus_conversations (user_id, updated_at DESC);
