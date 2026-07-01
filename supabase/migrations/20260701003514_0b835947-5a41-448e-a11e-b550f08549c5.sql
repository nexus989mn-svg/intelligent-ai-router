
-- =====================================================================
-- Nexus Bolt module — additive schema. Does not touch existing tables.
-- =====================================================================

-- Enums
DO $$ BEGIN
  CREATE TYPE public.bolt_runner_status AS ENUM ('offline','online','error','unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bolt_project_status AS ENUM ('draft','active','archived','error');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bolt_action_kind AS ENUM (
    'create_file','replace_file','delete_file','create_folder','move_file',
    'run_command','install_package','run_build','run_preview','run_tests',
    'commit_git','push_git','pull_git','deploy_project','custom'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bolt_action_status AS ENUM (
    'queued','dispatching','running','succeeded','failed','cancelled','awaiting_runner'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Runners
CREATE TABLE IF NOT EXISTS public.bolt_runners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  base_url text NOT NULL,
  auth_secret_name text NOT NULL DEFAULT 'NEXUS_RUNNER_TOKEN',
  status public.bolt_runner_status NOT NULL DEFAULT 'unknown',
  last_ping_at timestamptz,
  last_error text,
  version text,
  capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_runners TO authenticated;
GRANT ALL ON public.bolt_runners TO service_role;
ALTER TABLE public.bolt_runners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_runners_admin_all" ON public.bolt_runners
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 2. Projects
CREATE TABLE IF NOT EXISTS public.bolt_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  runner_id uuid REFERENCES public.bolt_runners(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  framework text,
  language text,
  status public.bolt_project_status NOT NULL DEFAULT 'draft',
  git_url text,
  git_branch text DEFAULT 'main',
  workspace_path text,
  dependencies jsonb NOT NULL DEFAULT '{}'::jsonb,
  environment jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_build_at timestamptz,
  last_deploy_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, slug)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_projects TO authenticated;
GRANT ALL ON public.bolt_projects TO service_role;
ALTER TABLE public.bolt_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_projects_admin_all" ON public.bolt_projects
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 3. Files
CREATE TABLE IF NOT EXISTS public.bolt_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.bolt_projects(id) ON DELETE CASCADE,
  path text NOT NULL,
  content text NOT NULL DEFAULT '',
  hash text,
  size_bytes integer NOT NULL DEFAULT 0,
  is_binary boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, path)
);
CREATE INDEX IF NOT EXISTS bolt_files_project_idx ON public.bolt_files(project_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_files TO authenticated;
GRANT ALL ON public.bolt_files TO service_role;
ALTER TABLE public.bolt_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_files_admin_all" ON public.bolt_files
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4. Actions (queue)
CREATE TABLE IF NOT EXISTS public.bolt_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.bolt_projects(id) ON DELETE CASCADE,
  runner_id uuid REFERENCES public.bolt_runners(id) ON DELETE SET NULL,
  kind public.bolt_action_kind NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status public.bolt_action_status NOT NULL DEFAULT 'queued',
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'nexus_ia',
  result jsonb,
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bolt_actions_project_idx ON public.bolt_actions(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bolt_actions_status_idx ON public.bolt_actions(status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_actions TO authenticated;
GRANT ALL ON public.bolt_actions TO service_role;
ALTER TABLE public.bolt_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_actions_admin_all" ON public.bolt_actions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 5. Action logs
CREATE TABLE IF NOT EXISTS public.bolt_action_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id uuid NOT NULL REFERENCES public.bolt_actions(id) ON DELETE CASCADE,
  stream text NOT NULL DEFAULT 'stdout',
  chunk text NOT NULL,
  seq integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bolt_action_logs_action_idx ON public.bolt_action_logs(action_id, seq);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_action_logs TO authenticated;
GRANT ALL ON public.bolt_action_logs TO service_role;
ALTER TABLE public.bolt_action_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_action_logs_admin_all" ON public.bolt_action_logs
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 6. Memory
CREATE TABLE IF NOT EXISTS public.bolt_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.bolt_projects(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  kind text NOT NULL DEFAULT 'context',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolt_memory TO authenticated;
GRANT ALL ON public.bolt_memory TO service_role;
ALTER TABLE public.bolt_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bolt_memory_admin_all" ON public.bolt_memory
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Reuse existing nexus_set_updated_at trigger
CREATE TRIGGER bolt_runners_updated_at BEFORE UPDATE ON public.bolt_runners
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
CREATE TRIGGER bolt_projects_updated_at BEFORE UPDATE ON public.bolt_projects
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
CREATE TRIGGER bolt_files_updated_at BEFORE UPDATE ON public.bolt_files
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
CREATE TRIGGER bolt_actions_updated_at BEFORE UPDATE ON public.bolt_actions
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
CREATE TRIGGER bolt_memory_updated_at BEFORE UPDATE ON public.bolt_memory
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
