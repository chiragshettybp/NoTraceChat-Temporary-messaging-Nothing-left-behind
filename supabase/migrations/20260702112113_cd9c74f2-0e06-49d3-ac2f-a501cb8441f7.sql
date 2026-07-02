ALTER TABLE public.dashboards ADD COLUMN IF NOT EXISTS creator_hash text;
CREATE INDEX IF NOT EXISTS dashboards_creator_hash_created_idx ON public.dashboards (creator_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS dashboards_creator_hash_status_idx ON public.dashboards (creator_hash, status, expires_at);