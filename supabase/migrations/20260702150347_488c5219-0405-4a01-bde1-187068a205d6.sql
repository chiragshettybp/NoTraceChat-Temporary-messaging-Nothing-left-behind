GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboards TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;
GRANT ALL ON public.conversations TO service_role;
GRANT ALL ON public.messages TO service_role;

ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dashboards_deny_all_anon ON public.dashboards;
DROP POLICY IF EXISTS dashboards_deny_all_authenticated ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_delete ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_insert ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_select ON public.dashboards;
DROP POLICY IF EXISTS dashboards_public_update ON public.dashboards;
DROP POLICY IF EXISTS dashboards_app_read ON public.dashboards;
DROP POLICY IF EXISTS dashboards_app_create ON public.dashboards;
DROP POLICY IF EXISTS dashboards_app_update ON public.dashboards;
DROP POLICY IF EXISTS dashboards_app_delete ON public.dashboards;

DROP POLICY IF EXISTS conversations_public_delete ON public.conversations;
DROP POLICY IF EXISTS conversations_public_insert ON public.conversations;
DROP POLICY IF EXISTS conversations_public_select ON public.conversations;
DROP POLICY IF EXISTS conversations_public_update ON public.conversations;
DROP POLICY IF EXISTS conversations_app_read ON public.conversations;
DROP POLICY IF EXISTS conversations_app_create ON public.conversations;
DROP POLICY IF EXISTS conversations_app_update ON public.conversations;
DROP POLICY IF EXISTS conversations_app_delete ON public.conversations;

DROP POLICY IF EXISTS messages_public_delete ON public.messages;
DROP POLICY IF EXISTS messages_public_insert ON public.messages;
DROP POLICY IF EXISTS messages_public_select ON public.messages;
DROP POLICY IF EXISTS messages_public_update ON public.messages;
DROP POLICY IF EXISTS messages_app_read ON public.messages;
DROP POLICY IF EXISTS messages_app_create ON public.messages;
DROP POLICY IF EXISTS messages_app_update ON public.messages;
DROP POLICY IF EXISTS messages_app_delete ON public.messages;

CREATE POLICY dashboards_public_select ON public.dashboards FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY dashboards_public_insert ON public.dashboards FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY dashboards_public_update ON public.dashboards FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY dashboards_public_delete ON public.dashboards FOR DELETE TO anon, authenticated USING (true);

CREATE POLICY conversations_public_select ON public.conversations FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY conversations_public_insert ON public.conversations FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY conversations_public_update ON public.conversations FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY conversations_public_delete ON public.conversations FOR DELETE TO anon, authenticated USING (true);

CREATE POLICY messages_public_select ON public.messages FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY messages_public_insert ON public.messages FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY messages_public_update ON public.messages FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY messages_public_delete ON public.messages FOR DELETE TO anon, authenticated USING (true);