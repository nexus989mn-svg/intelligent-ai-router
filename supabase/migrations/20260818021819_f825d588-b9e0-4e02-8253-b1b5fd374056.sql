ALTER TABLE public.mq_voices
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS external_voice_id text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ready',
  ADD COLUMN IF NOT EXISTS sample_seconds numeric;
ALTER TABLE public.mq_voices ALTER COLUMN sample_url SET DEFAULT '';