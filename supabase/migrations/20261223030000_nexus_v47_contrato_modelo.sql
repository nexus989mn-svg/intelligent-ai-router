-- V47: contrato em rascunho até o modelo ser aprovado pelo advogado (o admin libera depois).
ALTER TABLE public.nexus_contracts DROP CONSTRAINT IF EXISTS nexus_contracts_status_check;
ALTER TABLE public.nexus_contracts ADD CONSTRAINT nexus_contracts_status_check CHECK (status IN ('rascunho', 'enviado', 'assinado', 'cancelado'));
-- OmniRoute saiu da Nexus
DELETE FROM public.providers WHERE slug = 'omniroute';
