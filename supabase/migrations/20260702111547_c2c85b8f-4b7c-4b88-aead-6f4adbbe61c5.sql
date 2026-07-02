-- Dashboards: fully lock down direct anon/authenticated access.
-- All reads/writes must go through server functions using the admin client.
DROP POLICY IF EXISTS cap_dashboards_select ON public.dashboards;
DROP POLICY IF EXISTS cap_dashboards_insert ON public.dashboards;
DROP POLICY IF EXISTS cap_dashboards_update ON public.dashboards;
DROP POLICY IF EXISTS cap_dashboards_delete ON public.dashboards;

REVOKE ALL ON public.dashboards FROM anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;

CREATE POLICY dashboards_deny_all_anon
  ON public.dashboards
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Conversations: SELECT stays open (Realtime + host initial fetch rely on it;
-- conversation ids are v4 UUIDs and dashboard_id is the capability token).
-- All writes must go through server functions.
DROP POLICY IF EXISTS cap_conversations_insert ON public.conversations;
DROP POLICY IF EXISTS cap_conversations_update ON public.conversations;

CREATE POLICY conversations_deny_write_anon
  ON public.conversations
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

CREATE POLICY conversations_deny_update_anon
  ON public.conversations
  FOR UPDATE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Messages: SELECT stays open for Realtime; writes locked down.
DROP POLICY IF EXISTS cap_messages_insert ON public.messages;

CREATE POLICY messages_deny_write_anon
  ON public.messages
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

REVOKE INSERT, UPDATE, DELETE ON public.conversations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.messages FROM anon, authenticated;
GRANT ALL ON public.conversations TO service_role;
GRANT ALL ON public.messages TO service_role;