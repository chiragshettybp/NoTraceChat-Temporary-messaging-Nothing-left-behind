
-- Admin module foundation tables

CREATE TABLE public.admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  pin_hash text NOT NULL,
  pin_algo text NOT NULL DEFAULT 'pbkdf2-sha256-100000',
  pin_salt text NOT NULL,
  role text NOT NULL DEFAULT 'super_admin',
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  last_login_ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_users TO service_role;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all admin_users" ON public.admin_users FOR ALL USING (false) WITH CHECK (false);

CREATE TABLE public.admin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.admin_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
GRANT ALL ON public.admin_sessions TO service_role;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all admin_sessions" ON public.admin_sessions FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX admin_sessions_admin_idx ON public.admin_sessions(admin_id);
CREATE INDEX admin_sessions_expires_idx ON public.admin_sessions(expires_at);

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES public.admin_users(id) ON DELETE SET NULL,
  admin_email text,
  action text NOT NULL,
  target_type text,
  target_id text,
  before jsonb,
  after jsonb,
  metadata jsonb,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all admin_audit_log" ON public.admin_audit_log FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX admin_audit_log_created_idx ON public.admin_audit_log(created_at DESC);
CREATE INDEX admin_audit_log_admin_idx ON public.admin_audit_log(admin_id);
CREATE INDEX admin_audit_log_action_idx ON public.admin_audit_log(action);

CREATE TABLE public.admin_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name text NOT NULL DEFAULT 'NoTraceChat',
  maintenance_mode boolean NOT NULL DEFAULT false,
  default_dashboard_duration_seconds integer NOT NULL DEFAULT 86400,
  max_dashboard_duration_seconds integer NOT NULL DEFAULT 2592000,
  max_file_size_bytes integer NOT NULL DEFAULT 10485760,
  allowed_file_types jsonb NOT NULL DEFAULT '["image/*","application/pdf","text/*"]'::jsonb,
  cleanup_schedule_minutes integer NOT NULL DEFAULT 5,
  security_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_settings TO service_role;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all admin_settings" ON public.admin_settings FOR ALL USING (false) WITH CHECK (false);
INSERT INTO public.admin_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE public.ip_records (
  ip text PRIMARY KEY,
  country text,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  request_count bigint NOT NULL DEFAULT 0,
  dashboards_created integer NOT NULL DEFAULT 0,
  chats_created integer NOT NULL DEFAULT 0,
  files_uploaded integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.ip_records TO service_role;
ALTER TABLE public.ip_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all ip_records" ON public.ip_records FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX ip_records_last_seen_idx ON public.ip_records(last_seen DESC);

CREATE TABLE public.ip_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip text NOT NULL,
  kind text NOT NULL, -- 'block' | 'whitelist' | 'temp_ban'
  reason text,
  notes text,
  expires_at timestamptz,
  created_by uuid REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.ip_blocks TO service_role;
ALTER TABLE public.ip_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all ip_blocks" ON public.ip_blocks FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX ip_blocks_ip_idx ON public.ip_blocks(ip);
CREATE INDEX ip_blocks_expires_idx ON public.ip_blocks(expires_at);

CREATE TABLE public.rate_limit_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_dashboards_per_ip integer NOT NULL DEFAULT 5,
  max_chats_per_ip_per_hour integer NOT NULL DEFAULT 20,
  max_messages_per_minute integer NOT NULL DEFAULT 30,
  max_uploads_per_hour integer NOT NULL DEFAULT 20,
  max_upload_size_bytes integer NOT NULL DEFAULT 10485760,
  requests_per_minute integer NOT NULL DEFAULT 120,
  requests_per_hour integer NOT NULL DEFAULT 2000,
  burst_limit integer NOT NULL DEFAULT 20,
  cooldown_seconds integer NOT NULL DEFAULT 60,
  temp_ban_seconds integer NOT NULL DEFAULT 900,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.rate_limit_config TO service_role;
ALTER TABLE public.rate_limit_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all rate_limit_config" ON public.rate_limit_config FOR ALL USING (false) WITH CHECK (false);
INSERT INTO public.rate_limit_config (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE public.security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  severity text NOT NULL DEFAULT 'info',
  ip text,
  dashboard_id text,
  conversation_id uuid,
  message text NOT NULL,
  details jsonb,
  status text NOT NULL DEFAULT 'open',
  reviewed_by uuid REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all security_events" ON public.security_events FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX security_events_created_idx ON public.security_events(created_at DESC);
CREATE INDEX security_events_status_idx ON public.security_events(status);
CREATE INDEX security_events_kind_idx ON public.security_events(kind);

CREATE TABLE public.platform_metrics_daily (
  day date PRIMARY KEY,
  dashboards_created integer NOT NULL DEFAULT 0,
  chats_created integer NOT NULL DEFAULT 0,
  messages_sent integer NOT NULL DEFAULT 0,
  files_uploaded integer NOT NULL DEFAULT 0,
  storage_bytes bigint NOT NULL DEFAULT 0,
  bandwidth_bytes bigint NOT NULL DEFAULT 0,
  cleanup_success integer NOT NULL DEFAULT 0,
  cleanup_failed integer NOT NULL DEFAULT 0,
  rate_limited_requests integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.platform_metrics_daily TO service_role;
ALTER TABLE public.platform_metrics_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all platform_metrics_daily" ON public.platform_metrics_daily FOR ALL USING (false) WITH CHECK (false);

CREATE TABLE public.cleanup_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.cleanup_jobs TO service_role;
ALTER TABLE public.cleanup_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny all cleanup_jobs" ON public.cleanup_jobs FOR ALL USING (false) WITH CHECK (false);
CREATE INDEX cleanup_jobs_status_idx ON public.cleanup_jobs(status);
CREATE INDEX cleanup_jobs_scheduled_idx ON public.cleanup_jobs(scheduled_for);
