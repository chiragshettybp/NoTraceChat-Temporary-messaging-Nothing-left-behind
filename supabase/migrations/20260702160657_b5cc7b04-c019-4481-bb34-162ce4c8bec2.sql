
DROP POLICY IF EXISTS dashboards_public_select ON public.dashboards;
DROP POLICY IF EXISTS conversations_public_select ON public.conversations;
DROP POLICY IF EXISTS messages_public_select ON public.messages;

REVOKE ALL ON public.dashboards FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.conversations FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.messages FROM anon, authenticated, PUBLIC;

ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND (qual ILIKE '%chat-files%' OR with_check ILIKE '%chat-files%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', p.policyname);
  END LOOP;
END $$;
