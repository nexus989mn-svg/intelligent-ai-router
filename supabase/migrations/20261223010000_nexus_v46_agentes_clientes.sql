-- =====================================================================
-- Nexus IA V46 — Agentes de atendimento (estilo GPT Maker), Clientes, Contratos e WhatsApp.
-- Rode DEPOIS dos SQL da V42 e V44. Aditivo: não apaga nem altera dados existentes
-- (a tabela antiga nexus_agents, dos especialistas da Nexus, continua igual).
-- Ninguém acessa estas tabelas pelo navegador: tudo passa pelo servidor da Nexus, que confere o dono.
-- =====================================================================

-- 1) Clientes: só nascem quando um agente/AI OS é aprovado para eles (nunca cadastro vazio).
CREATE TABLE IF NOT EXISTS public.nexus_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 160),
  doc TEXT CHECK (doc IS NULL OR length(doc) <= 30),          -- CPF/CNPJ
  email TEXT CHECK (email IS NULL OR length(email) <= 160),
  phone TEXT CHECK (phone IS NULL OR length(phone) <= 30),
  address TEXT CHECK (address IS NULL OR length(address) <= 300),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_clients_owner_idx ON public.nexus_clients (owner_id, created_at DESC);

-- 2) Agentes de atendimento (e AI OS): nascem na aba Teste; aprovados vão para um cliente.
CREATE TABLE IF NOT EXISTS public.nexus_bots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'agent' CHECK (kind IN ('agent', 'aios')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  -- endereço público do agente (balão, API, WhatsApp): aleatório, não dá para adivinhar
  public_id TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  status TEXT NOT NULL DEFAULT 'teste' CHECK (status IN ('teste', 'ativo', 'pausado')),
  client_id UUID REFERENCES public.nexus_clients (id) ON DELETE SET NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,      -- persona, instruções, horários, ferramentas, agenda…
  model_test JSONB,                               -- {provider_slug, model_id} (gratuito, para demonstração)
  model_prod JSONB,                               -- {provider_slug, model_id} (pago, para operar o cliente)
  security JSONB,                                 -- último teste do Security Lab {status, score, at, results}
  allowed_origins TEXT[] NOT NULL DEFAULT '{}',   -- sites onde o balão pode rodar (vazio = qualquer um)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'teste' OR client_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS nexus_bots_owner_idx ON public.nexus_bots (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS nexus_bots_client_idx ON public.nexus_bots (client_id);

-- 3) Conhecimento do agente (pedaços de texto; a resposta só pode vir daqui e das instruções)
CREATE TABLE IF NOT EXISTS public.nexus_bot_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 6000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_bot_knowledge_bot_idx ON public.nexus_bot_knowledge (bot_id);

-- 4) Contatos (quem conversa com o agente) com a "ficha" e o resumo da conversa
CREATE TABLE IF NOT EXISTS public.nexus_bot_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('teste', 'web', 'api', 'whatsapp')),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 120),
  name TEXT CHECK (name IS NULL OR length(name) <= 120),
  phone TEXT CHECK (phone IS NULL OR length(phone) <= 30),
  profile JSONB NOT NULL DEFAULT '{}'::jsonb,     -- fatos que o contato disse (preferências, pedidos)
  summary TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 6000),
  summarized_until TIMESTAMPTZ,                   -- mensagens até aqui já estão no resumo
  human BOOLEAN NOT NULL DEFAULT false,           -- um humano assumiu: o agente fica quieto
  msg_count INTEGER NOT NULL DEFAULT 0,
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bot_id, channel, external_id)
);
CREATE INDEX IF NOT EXISTS nexus_bot_contacts_bot_idx ON public.nexus_bot_contacts (bot_id, last_at DESC);

CREATE TABLE IF NOT EXISTS public.nexus_bot_messages (
  id BIGSERIAL PRIMARY KEY,
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES public.nexus_bot_contacts (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'human', 'tool')),
  content TEXT NOT NULL CHECK (length(content) <= 12000),
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_bot_messages_contact_idx ON public.nexus_bot_messages (contact_id, created_at DESC);

-- 5) Agenda: serviços e marcações. Conflito de horário é impossível: o banco confere com trava.
CREATE TABLE IF NOT EXISTS public.nexus_bot_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 5 AND 600),
  price TEXT CHECK (price IS NULL OR length(price) <= 60),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_bot_services_bot_idx ON public.nexus_bot_services (bot_id);

CREATE TABLE IF NOT EXISTS public.nexus_bot_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.nexus_bot_services (id) ON DELETE SET NULL,
  contact_id UUID REFERENCES public.nexus_bot_contacts (id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL CHECK (length(customer_name) BETWEEN 1 AND 120),
  customer_phone TEXT CHECK (customer_phone IS NULL OR length(customer_phone) <= 30),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmado' CHECK (status IN ('confirmado', 'cancelado')),
  source TEXT NOT NULL DEFAULT 'agente' CHECK (source IN ('agente', 'site', 'painel')),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
ALTER TABLE public.nexus_bot_bookings ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS nexus_bot_bookings_time_idx ON public.nexus_bot_bookings (bot_id, starts_at);

/** Marca um horário só se estiver livre (trava por agente: dois pedidos ao mesmo tempo não pegam o mesmo horário). */
CREATE OR REPLACE FUNCTION public.nexus_book_slot(
  _bot UUID, _service UUID, _contact UUID, _name TEXT, _phone TEXT, _start TIMESTAMPTZ, _end TIMESTAMPTZ, _source TEXT, _notes TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(_bot::text));
  IF _end <= _start THEN RAISE EXCEPTION 'horario_invalido'; END IF;
  IF _start < now() THEN RAISE EXCEPTION 'horario_passado'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.nexus_bot_bookings
    WHERE bot_id = _bot AND status = 'confirmado' AND starts_at < _end AND ends_at > _start
  ) THEN
    RAISE EXCEPTION 'horario_ocupado';
  END IF;
  INSERT INTO public.nexus_bot_bookings (bot_id, service_id, contact_id, customer_name, customer_phone, starts_at, ends_at, source, notes)
  VALUES (_bot, _service, _contact, left(_name, 120), left(_phone, 30), _start, _end, coalesce(_source, 'agente'), left(coalesce(_notes, ''), 1000))
  RETURNING id INTO _id;
  RETURN _id;
END;
$$;

-- 6) Contratos: gerados pela Nexus com os dados do fechamento; assinados pelo link
CREATE TABLE IF NOT EXISTS public.nexus_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.nexus_clients (id) ON DELETE CASCADE,
  bot_id UUID REFERENCES public.nexus_bots (id) ON DELETE SET NULL,
  terms JSONB NOT NULL DEFAULT '{}'::jsonb,       -- valores, pagamento, manutenção, prazo, extras
  body TEXT NOT NULL CHECK (length(body) BETWEEN 50 AND 60000),
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado', 'assinado', 'cancelado')),
  sign_token TEXT NOT NULL UNIQUE CHECK (length(sign_token) >= 32),
  signer_name TEXT,
  signer_doc TEXT,
  signature JSONB,                                -- traços da assinatura (desenhada com o dedo)
  signer_ip TEXT,
  signer_ua TEXT,
  signed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_contracts_client_idx ON public.nexus_contracts (client_id, created_at DESC);

-- 7) WhatsApp: servidores (teste grátis / clientes 24h) e números ligados a cada agente
CREATE TABLE IF NOT EXISTS public.nexus_wa_servers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  url TEXT NOT NULL CHECK (url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/.*)?$'),
  tier TEXT NOT NULL DEFAULT 'teste' CHECK (tier IN ('teste', 'clientes')),
  secret_cipher TEXT NOT NULL,                    -- segredo compartilhado (cifrado no cofre)
  last_seen TIMESTAMPTZ,
  last_status JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.nexus_wa_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  bot_id UUID NOT NULL REFERENCES public.nexus_bots (id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('web', 'cloud')),
  server_id UUID REFERENCES public.nexus_wa_servers (id) ON DELETE SET NULL,
  phone TEXT CHECK (phone IS NULL OR phone ~ '^[0-9]{8,15}$'),
  status TEXT NOT NULL DEFAULT 'desconectado' CHECK (status IN ('desconectado', 'qr', 'conectado', 'erro')),
  qr TEXT,                                        -- QR Code atual (só enquanto conecta)
  session_cipher TEXT,                            -- sessão do WhatsApp Web (cifrada; servidor pode ser trocado)
  cloud JSONB,                                    -- API oficial: {phone_number_id, token_cipher, verify_token}
  month TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM'),
  sent_month INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_wa_numbers_bot_idx ON public.nexus_wa_numbers (bot_id);

-- 8) Segurança: tudo só pelo servidor
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['nexus_clients', 'nexus_bots', 'nexus_bot_knowledge', 'nexus_bot_contacts', 'nexus_bot_messages',
    'nexus_bot_services', 'nexus_bot_bookings', 'nexus_contracts', 'nexus_wa_servers', 'nexus_wa_numbers'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE public.nexus_bot_messages_id_seq TO service_role;
REVOKE EXECUTE ON FUNCTION public.nexus_book_slot(UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nexus_book_slot(UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT) TO service_role;
