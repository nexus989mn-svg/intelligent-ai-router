-- DEV.AI: provider nativo da NEXUS. A autenticação é resolvida no servidor
-- pelo fluxo automático de autorização por IP; nenhuma chave é gravada no banco.
INSERT INTO public.providers
  (slug, name, secret_name, base_url, default_model, enabled, status, queue_position, notes)
SELECT
  'devai',
  'DEV.AI',
  'KEYLESS',
  'https://planoia.ticketconnect360.com',
  NULL,
  false,
  'disabled',
  COALESCE((SELECT MAX(queue_position) FROM public.providers), 0) + 1,
  'Provisionamento automático por IP público de saída do host da NEXUS.'
WHERE NOT EXISTS (SELECT 1 FROM public.providers WHERE slug = 'devai');
