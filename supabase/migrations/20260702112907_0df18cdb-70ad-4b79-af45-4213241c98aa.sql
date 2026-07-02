-- 1) Drop permissive SELECT policies and revoke SELECT from browser roles
DROP POLICY IF EXISTS cap_messages_select ON public.messages;
DROP POLICY IF EXISTS cap_conversations_select ON public.conversations;
REVOKE SELECT ON public.messages FROM anon, authenticated;
REVOKE SELECT ON public.conversations FROM anon, authenticated;

-- 2) Stop broadcasting row changes on these tables; server will use broadcast API instead
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.messages;
EXCEPTION WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.conversations;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- 3) Ensure service_role retains full access (server functions rely on it)
GRANT ALL ON public.messages TO service_role;
GRANT ALL ON public.conversations TO service_role;