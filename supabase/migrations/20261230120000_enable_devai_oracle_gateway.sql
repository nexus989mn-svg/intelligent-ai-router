-- DEV.AI compartilhada: usa exclusivamente o gateway privado da Oracle.
-- A chave fica em variável de ambiente do servidor; nenhuma credencial é gravada no banco.
UPDATE public.providers
SET
  name = 'DEV.AI',
  secret_name = 'KEYLESS',
  base_url = 'https://iadev.duckdns.org/v1',
  enabled = true,
  status = 'active',
  notes = 'Gateway compartilhado da Oracle para admin e membros ativos; autenticação via DEVAI_GATEWAY_API_KEY no servidor.'
WHERE slug = 'devai';

INSERT INTO public.providers
  (slug, name, secret_name, base_url, default_model, enabled, status, queue_position, notes)
SELECT
  'devai',
  'DEV.AI',
  'KEYLESS',
  'https://iadev.duckdns.org/v1',
  NULL,
  true,
  'active',
  COALESCE((SELECT MAX(queue_position) FROM public.providers), 0) + 1,
  'Gateway compartilhado da Oracle para admin e membros ativos; autenticação via DEVAI_GATEWAY_API_KEY no servidor.'
WHERE NOT EXISTS (SELECT 1 FROM public.providers WHERE slug = 'devai');
