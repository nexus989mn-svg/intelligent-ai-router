-- DEV.AI: único provedor pago compartilhado, servido pelo gateway da Oracle.
-- A chave do gateway fica somente no ambiente do servidor (DEVAI_GATEWAY_API_KEY).
INSERT INTO public.providers
  (slug, name, secret_name, base_url, default_model, enabled, status, queue_position, notes)
VALUES
  (
    'devai',
    'DEV.AI',
    'KEYLESS',
    'https://iadev.duckdns.org/v1',
    NULL,
    true,
    'active',
    COALESCE((SELECT MAX(queue_position) FROM public.providers), 0) + 1,
    'Gateway compartilhado DEV.AI hospedado na Oracle; autenticação no servidor NEXUS.'
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  secret_name = 'KEYLESS',
  base_url = EXCLUDED.base_url,
  enabled = true,
  status = 'active',
  notes = EXCLUDED.notes;
