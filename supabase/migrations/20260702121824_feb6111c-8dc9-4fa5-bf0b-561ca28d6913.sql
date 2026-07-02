DROP POLICY IF EXISTS dashboards_deny_all_anon ON public.dashboards;
DROP POLICY IF EXISTS conversations_deny_write_anon ON public.conversations;
DROP POLICY IF EXISTS conversations_deny_update_anon ON public.conversations;
DROP POLICY IF EXISTS messages_deny_write_anon ON public.messages;

ALTER TABLE public.dashboards DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages DISABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboards TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;
GRANT ALL ON public.conversations TO service_role;
GRANT ALL ON public.messages TO service_role;