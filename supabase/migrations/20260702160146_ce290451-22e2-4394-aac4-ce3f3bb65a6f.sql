
-- ============================================================================
-- Lock down public RLS: server functions (service role) handle all writes.
-- Client keeps read access for realtime & lookups, except sensitive columns.
-- ============================================================================

-- DASHBOARDS: drop permissive write policies; restrict SELECT to non-sensitive columns
DROP POLICY IF EXISTS dashboards_public_insert ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_update ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_delete ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_select ON public.dashboards;

CREATE POLICY dashboards_public_select ON public.dashboards
  FOR SELECT TO anon, authenticated USING (true);

-- Revoke broad table-level privileges and re-grant only safe columns.
REVOKE ALL ON public.dashboards FROM anon, authenticated;
GRANT SELECT (
  dashboard_id,
  public_chat_code,
  status,
  expires_at,
  created_at,
  last_activity,
  chat_count,
  duration_seconds,
  settings
) ON public.dashboards TO anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;

-- CONVERSATIONS: drop permissive write policies; keep SELECT for reads/realtime
DROP POLICY IF EXISTS conversations_public_insert ON public.conversations;
DROP POLICY IF EXISTS conversations_public_update ON public.conversations;
DROP POLICY IF EXISTS conversations_public_delete ON public.conversations;
DROP POLICY IF EXISTS conversations_public_select ON public.conversations;

CREATE POLICY conversations_public_select ON public.conversations
  FOR SELECT TO anon, authenticated USING (true);

REVOKE INSERT, UPDATE, DELETE ON public.conversations FROM anon, authenticated;
GRANT SELECT ON public.conversations TO anon, authenticated;
GRANT ALL ON public.conversations TO service_role;

-- MESSAGES: drop permissive write policies; keep SELECT for reads/realtime
DROP POLICY IF EXISTS messages_public_insert ON public.messages;
DROP POLICY IF EXISTS messages_public_update ON public.messages;
DROP POLICY IF EXISTS messages_public_delete ON public.messages;
DROP POLICY IF EXISTS messages_public_select ON public.messages;

CREATE POLICY messages_public_select ON public.messages
  FOR SELECT TO anon, authenticated USING (true);

REVOKE INSERT, UPDATE, DELETE ON public.messages FROM anon, authenticated;
GRANT SELECT ON public.messages TO anon, authenticated;
GRANT ALL ON public.messages TO service_role;

-- STORAGE: chat-files bucket — remove any anon/auth read/write policies.
-- All uploads and downloads go through server-generated signed URLs.
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (qual LIKE '%chat-files%' OR with_check LIKE '%chat-files%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', p.policyname);
  END LOOP;
END $$;
