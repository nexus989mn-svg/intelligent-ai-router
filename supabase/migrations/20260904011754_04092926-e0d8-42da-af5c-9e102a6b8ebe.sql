CREATE TABLE IF NOT EXISTS public.executor_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE,
  enabled boolean NOT NULL DEFAULT true,
  callback_url text,
  callback_secret_name text,
  max_concurrent_browsers integer NOT NULL DEFAULT 3,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.executor_websites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.executor_companies(id) ON DELETE CASCADE,
  label text NOT NULL,
  url text NOT NULL,
  platform text,
  enabled boolean NOT NULL DEFAULT true,
  hints jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executor_websites_company_idx ON public.executor_websites(company_id);

CREATE TABLE IF NOT EXISTS public.executor_company_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.executor_companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.executor_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.executor_companies(id) ON DELETE CASCADE,
  website_id uuid NOT NULL REFERENCES public.executor_websites(id) ON DELETE CASCADE,
  conversation_id text,
  status text NOT NULL DEFAULT 'queued',
  action text NOT NULL DEFAULT 'book',
  url text NOT NULL,
  service text,
  requested_date date,
  requested_time text,
  customer_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  instructions text,
  plan jsonb NOT NULL DEFAULT '[]'::jsonb,
  current_url text,
  current_action text,
  evidence jsonb,
  result jsonb,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  browser_session_id text,
  live_url text,
  callback_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT executor_tasks_status_chk CHECK (status IN (
    'queued','starting','running','waiting','needs_customer','needs_intervention',
    'needs_confirmation','completed','failed','cancelled'
  )),
  CONSTRAINT executor_tasks_action_chk CHECK (action IN ('book','availability','cancel','reschedule','link'))
);
CREATE INDEX IF NOT EXISTS executor_tasks_company_idx ON public.executor_tasks(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS executor_tasks_status_idx ON public.executor_tasks(status, created_at);

CREATE TABLE IF NOT EXISTS public.executor_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.executor_tasks(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'info',
  message text NOT NULL,
  action text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executor_logs_task_idx ON public.executor_logs(task_id, created_at);

CREATE TABLE IF NOT EXISTS public.executor_screenshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.executor_tasks(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executor_screenshots_task_idx ON public.executor_screenshots(task_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.executor_companies TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.executor_websites TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.executor_company_users TO authenticated;
GRANT SELECT, UPDATE ON public.executor_tasks TO authenticated;
GRANT SELECT ON public.executor_logs TO authenticated;
GRANT SELECT ON public.executor_screenshots TO authenticated;
GRANT ALL ON public.executor_companies TO service_role;
GRANT ALL ON public.executor_websites TO service_role;
GRANT ALL ON public.executor_company_users TO service_role;
GRANT ALL ON public.executor_tasks TO service_role;
GRANT ALL ON public.executor_logs TO service_role;
GRANT ALL ON public.executor_screenshots TO service_role;

ALTER TABLE public.executor_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executor_websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executor_company_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executor_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executor_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executor_screenshots ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.executor_is_member(_company uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.executor_company_users m
    WHERE m.company_id = _company AND m.user_id = auth.uid()
  );
$$;
REVOKE EXECUTE ON FUNCTION public.executor_is_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.executor_is_member(uuid) TO authenticated;

DROP POLICY IF EXISTS "executor_companies_admin_all" ON public.executor_companies;
CREATE POLICY "executor_companies_admin_all" ON public.executor_companies
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_companies_member_select" ON public.executor_companies;
CREATE POLICY "executor_companies_member_select" ON public.executor_companies
  FOR SELECT TO authenticated USING (public.executor_is_member(id));

DROP POLICY IF EXISTS "executor_websites_admin_all" ON public.executor_websites;
CREATE POLICY "executor_websites_admin_all" ON public.executor_websites
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_websites_member_select" ON public.executor_websites;
CREATE POLICY "executor_websites_member_select" ON public.executor_websites
  FOR SELECT TO authenticated USING (public.executor_is_member(company_id));

DROP POLICY IF EXISTS "executor_company_users_admin_all" ON public.executor_company_users;
CREATE POLICY "executor_company_users_admin_all" ON public.executor_company_users
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_company_users_self_select" ON public.executor_company_users;
CREATE POLICY "executor_company_users_self_select" ON public.executor_company_users
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "executor_tasks_admin_all" ON public.executor_tasks;
CREATE POLICY "executor_tasks_admin_all" ON public.executor_tasks
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_tasks_member_select" ON public.executor_tasks;
CREATE POLICY "executor_tasks_member_select" ON public.executor_tasks
  FOR SELECT TO authenticated USING (public.executor_is_member(company_id));

DROP POLICY IF EXISTS "executor_logs_admin_select" ON public.executor_logs;
CREATE POLICY "executor_logs_admin_select" ON public.executor_logs
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_logs_member_select" ON public.executor_logs;
CREATE POLICY "executor_logs_member_select" ON public.executor_logs
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.executor_tasks t WHERE t.id = task_id AND public.executor_is_member(t.company_id)
  ));

DROP POLICY IF EXISTS "executor_shots_admin_select" ON public.executor_screenshots;
CREATE POLICY "executor_shots_admin_select" ON public.executor_screenshots
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "executor_shots_member_select" ON public.executor_screenshots;
CREATE POLICY "executor_shots_member_select" ON public.executor_screenshots
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.executor_tasks t WHERE t.id = task_id AND public.executor_is_member(t.company_id)
  ));

DROP TRIGGER IF EXISTS executor_companies_updated ON public.executor_companies;
CREATE TRIGGER executor_companies_updated BEFORE UPDATE ON public.executor_companies
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
DROP TRIGGER IF EXISTS executor_websites_updated ON public.executor_websites;
CREATE TRIGGER executor_websites_updated BEFORE UPDATE ON public.executor_websites
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();
DROP TRIGGER IF EXISTS executor_tasks_updated ON public.executor_tasks;
CREATE TRIGGER executor_tasks_updated BEFORE UPDATE ON public.executor_tasks
  FOR EACH ROW EXECUTE FUNCTION public.nexus_set_updated_at();

DO $$ BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.executor_tasks; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.executor_logs; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
ALTER TABLE public.executor_tasks REPLICA IDENTITY FULL;
ALTER TABLE public.executor_logs REPLICA IDENTITY FULL;