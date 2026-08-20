ALTER TABLE public.mq_voices ADD COLUMN IF NOT EXISTS api_token text;
UPDATE public.mq_voices SET api_token = 'nxv_' || replace(gen_random_uuid()::text, '-', '') WHERE api_token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS mq_voices_api_token_key ON public.mq_voices (api_token);