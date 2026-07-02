DROP POLICY IF EXISTS dashboards_allow_all ON public.dashboards;
DROP POLICY IF EXISTS conversations_allow_all ON public.conversations;
DROP POLICY IF EXISTS messages_allow_all ON public.messages;

DROP POLICY IF EXISTS dashboards_public_select ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_insert ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_update ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_delete ON public.dashboards;
DROP POLICY IF EXISTS conversations_public_select ON public.conversations;
DROP POLICY IF EXISTS conversations_public_insert ON public.conversations;
DROP POLICY IF EXISTS conversations_public_update ON public.conversations;
DROP POLICY IF EXISTS conversations_public_delete ON public.conversations;
DROP POLICY IF EXISTS messages_public_select ON public.messages;
DROP POLICY IF EXISTS messages_public_insert ON public.messages;
DROP POLICY IF EXISTS messages_public_update ON public.messages;
DROP POLICY IF EXISTS messages_public_delete ON public.messages;

CREATE POLICY dashboards_public_select
  ON public.dashboards
  FOR SELECT
  TO anon, authenticated
  USING (dashboard_id IS NOT NULL);

CREATE POLICY dashboards_public_insert
  ON public.dashboards
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (dashboard_id IS NOT NULL);

CREATE POLICY dashboards_public_update
  ON public.dashboards
  FOR UPDATE
  TO anon, authenticated
  USING (dashboard_id IS NOT NULL)
  WITH CHECK (dashboard_id IS NOT NULL);

CREATE POLICY dashboards_public_delete
  ON public.dashboards
  FOR DELETE
  TO anon, authenticated
  USING (dashboard_id IS NOT NULL);

CREATE POLICY conversations_public_select
  ON public.conversations
  FOR SELECT
  TO anon, authenticated
  USING (id IS NOT NULL);

CREATE POLICY conversations_public_insert
  ON public.conversations
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (id IS NOT NULL);

CREATE POLICY conversations_public_update
  ON public.conversations
  FOR UPDATE
  TO anon, authenticated
  USING (id IS NOT NULL)
  WITH CHECK (id IS NOT NULL);

CREATE POLICY conversations_public_delete
  ON public.conversations
  FOR DELETE
  TO anon, authenticated
  USING (id IS NOT NULL);

CREATE POLICY messages_public_select
  ON public.messages
  FOR SELECT
  TO anon, authenticated
  USING (id IS NOT NULL);

CREATE POLICY messages_public_insert
  ON public.messages
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (id IS NOT NULL);

CREATE POLICY messages_public_update
  ON public.messages
  FOR UPDATE
  TO anon, authenticated
  USING (id IS NOT NULL)
  WITH CHECK (id IS NOT NULL);

CREATE POLICY messages_public_delete
  ON public.messages
  FOR DELETE
  TO anon, authenticated
  USING (id IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboards TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;
GRANT ALL ON public.conversations TO service_role;
GRANT ALL ON public.messages TO service_role;