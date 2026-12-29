-- DEV.AI: provider nativo da NEXUS. A autenticação é resolvida no servidor
-- a partir de DEVAI_DEVICE_TOKEN ou ~/.devai/device; nenhuma chave é gravada no banco.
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
  'Autenticação por dispositivo; configure DEVAI_DEVICE_TOKEN ou ~/.devai/device no host da NEXUS.'
WHERE NOT EXISTS (SELECT 1 FROM public.providers WHERE slug = 'devai');
