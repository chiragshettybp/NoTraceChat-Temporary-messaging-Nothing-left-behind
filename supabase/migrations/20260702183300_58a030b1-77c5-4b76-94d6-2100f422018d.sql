DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polname = 'deny_all_dashboards' AND polrelid = 'public.dashboards'::regclass
  ) THEN
    CREATE POLICY deny_all_dashboards
    ON public.dashboards
    FOR ALL
    TO anon, authenticated
    USING (false)
    WITH CHECK (false);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polname = 'deny_all_conversations' AND polrelid = 'public.conversations'::regclass
  ) THEN
    CREATE POLICY deny_all_conversations
    ON public.conversations
    FOR ALL
    TO anon, authenticated
    USING (false)
    WITH CHECK (false);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polname = 'deny_all_messages' AND polrelid = 'public.messages'::regclass
  ) THEN
    CREATE POLICY deny_all_messages
    ON public.messages
    FOR ALL
    TO anon, authenticated
    USING (false)
    WITH CHECK (false);
  END IF;
END $$;