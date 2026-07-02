
ALTER TABLE public.dashboards
  ADD COLUMN failed_unlock_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN unlock_locked_until TIMESTAMPTZ;
