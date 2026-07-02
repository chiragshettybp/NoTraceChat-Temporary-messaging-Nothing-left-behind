
-- Dashboards: temporary, PIN-protected inboxes. No user accounts.
CREATE TABLE public.dashboards (
  dashboard_id TEXT PRIMARY KEY,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_algo TEXT NOT NULL DEFAULT 'pbkdf2-sha256-200000',
  public_chat_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  duration_seconds INTEGER NOT NULL,
  chat_count INTEGER NOT NULL DEFAULT 0,
  settings JSONB NOT NULL DEFAULT '{"typing":true,"files":true,"realtime":true,"notifications":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_activity TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_dashboards_expires_at ON public.dashboards(expires_at);
CREATE INDEX idx_dashboards_public_chat_code ON public.dashboards(public_chat_code);

-- Access is only via server functions using service role. No client access.
GRANT ALL ON public.dashboards TO service_role;

ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;

-- No client-facing policies: anon/authenticated cannot read or write directly.
-- All operations go through server functions with admin client.
