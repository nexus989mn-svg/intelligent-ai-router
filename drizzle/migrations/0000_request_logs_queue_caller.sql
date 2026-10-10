ALTER TABLE public.request_logs ADD COLUMN IF NOT EXISTS queue text, ADD COLUMN IF NOT EXISTS caller text;
CREATE INDEX IF NOT EXISTS request_logs_queue_idx ON public.request_logs (queue, ts DESC);