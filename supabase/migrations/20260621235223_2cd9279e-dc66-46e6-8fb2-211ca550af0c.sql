
-- =========================
-- ENUMS
-- =========================
CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TYPE public.provider_status AS ENUM ('active', 'no_credit', 'error', 'disabled', 'testing');

-- =========================
-- PROFILES
-- =========================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles_self_select" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

-- =========================
-- USER ROLES
-- =========================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_roles_self_select" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

-- Admins can read all roles
CREATE POLICY "user_roles_admin_select" ON public.user_roles FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "user_roles_admin_all" ON public.user_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================
-- NEW USER TRIGGER (create profile + auto admin for nexus989mn@gmail.com)
-- =========================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email) VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;

  IF NEW.email = 'nexus989mn@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =========================
-- PROVIDERS
-- =========================
CREATE TABLE public.providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  secret_name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  default_model TEXT,
  enabled BOOLEAN NOT NULL DEFAULT false,
  status provider_status NOT NULL DEFAULT 'disabled',
  queue_position INT NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  last_error_at TIMESTAMPTZ,
  last_error TEXT,
  avg_response_ms INT NOT NULL DEFAULT 0,
  request_count INT NOT NULL DEFAULT 0,
  success_count INT NOT NULL DEFAULT 0,
  error_count INT NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.providers TO authenticated;
GRANT ALL ON public.providers TO service_role;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "providers_admin_all" ON public.providers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "providers_authenticated_read" ON public.providers FOR SELECT TO authenticated USING (true);

-- =========================
-- REQUEST LOGS
-- =========================
CREATE TABLE public.request_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  provider_id UUID REFERENCES public.providers(id) ON DELETE SET NULL,
  provider_slug TEXT,
  model TEXT,
  latency_ms INT,
  status TEXT,
  http_status INT,
  error TEXT,
  switch_reason TEXT,
  est_tokens INT,
  success BOOLEAN NOT NULL DEFAULT false
);
GRANT SELECT ON public.request_logs TO authenticated;
GRANT ALL ON public.request_logs TO service_role;
ALTER TABLE public.request_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "logs_admin_all" ON public.request_logs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX request_logs_ts_idx ON public.request_logs (ts DESC);

-- =========================
-- SETTINGS
-- =========================
CREATE TABLE public.settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.settings TO authenticated;
GRANT ALL ON public.settings TO service_role;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings_admin_all" ON public.settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================
-- SEED 13 PROVIDERS (disabled until keys validated)
-- =========================
INSERT INTO public.providers (slug, name, secret_name, base_url, default_model, queue_position) VALUES
  ('openrouter', 'OpenRouter', 'OPENROUTER_API_KEY', 'https://openrouter.ai/api/v1', 'meta-llama/llama-3.1-8b-instruct:free', 1),
  ('groq', 'Groq', 'GROQ_API_KEY', 'https://api.groq.com/openai/v1', 'llama-3.1-8b-instant', 2),
  ('gemini', 'Google Gemini', 'GEMINI_API_KEY', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.0-flash', 3),
  ('cerebras', 'Cerebras', 'CEREBRAS_API_KEY', 'https://api.cerebras.ai/v1', 'llama3.1-8b', 4),
  ('cloudflare', 'Cloudflare Workers AI', 'CLOUDFLARE_API_TOKEN', 'https://api.cloudflare.com/client/v4', '@cf/meta/llama-3.1-8b-instruct', 5),
  ('mistral', 'Mistral', 'MISTRAL_API_KEY', 'https://api.mistral.ai/v1', 'mistral-small-latest', 6),
  ('deepinfra', 'DeepInfra', 'DEEPINFRA_API_KEY', 'https://api.deepinfra.com/v1/openai', 'meta-llama/Meta-Llama-3.1-8B-Instruct', 7),
  ('sambanova', 'SambaNova', 'SAMBANOVA_API_KEY', 'https://api.sambanova.ai/v1', 'Meta-Llama-3.1-8B-Instruct', 8),
  ('nvidia', 'NVIDIA NIM', 'NVIDIA_NIM_API_KEY', 'https://integrate.api.nvidia.com/v1', 'meta/llama-3.1-8b-instruct', 9),
  ('cohere', 'Cohere', 'COHERE_API_KEY', 'https://api.cohere.ai/compatibility/v1', 'command-r', 10),
  ('fireworks', 'Fireworks', 'FIREWORKS_API_KEY', 'https://api.fireworks.ai/inference/v1', 'accounts/fireworks/models/llama-v3p1-8b-instruct', 11),
  ('github', 'GitHub Models', 'GITHUB_MODELS_TOKEN', 'https://models.inference.ai.azure.com', 'gpt-4o-mini', 12),
  ('novita', 'Novita', 'NOVITA_API_KEY', 'https://api.novita.ai/v3/openai', 'meta-llama/llama-3.1-8b-instruct', 13);

-- Default settings
INSERT INTO public.settings (key, value) VALUES
  ('maintenance_mode', '{"enabled": false}'::jsonb),
  ('gateway_token', '{"token": null}'::jsonb);
