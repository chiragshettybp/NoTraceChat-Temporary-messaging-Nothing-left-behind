
-- CONVERSATIONS
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dashboard_id text NOT NULL REFERENCES public.dashboards(dashboard_id) ON DELETE CASCADE,
  anon_number integer NOT NULL,
  status text NOT NULL DEFAULT 'active',
  unread_host integer NOT NULL DEFAULT 0,
  last_activity timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX conversations_dashboard_id_idx ON public.conversations (dashboard_id, last_activity DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO anon, authenticated;
GRANT ALL ON public.conversations TO service_role;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

-- The dashboard_id is a 22-char secret capability; anyone who knows it may
-- read/write its conversations. This is intentional for the anonymous model.
CREATE POLICY "cap_conversations_select" ON public.conversations
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "cap_conversations_insert" ON public.conversations
  FOR INSERT TO anon, authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.dashboards d
            WHERE d.dashboard_id = conversations.dashboard_id
              AND d.status = 'active'
              AND d.expires_at > now())
  );
CREATE POLICY "cap_conversations_update" ON public.conversations
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- MESSAGES
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  dashboard_id text NOT NULL REFERENCES public.dashboards(dashboard_id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('host','visitor')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation_idx ON public.messages (conversation_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO anon, authenticated;
GRANT ALL ON public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cap_messages_select" ON public.messages
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "cap_messages_insert" ON public.messages
  FOR INSERT TO anon, authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.conversations c
            JOIN public.dashboards d ON d.dashboard_id = c.dashboard_id
            WHERE c.id = messages.conversation_id
              AND c.status = 'active'
              AND d.status = 'active'
              AND d.expires_at > now())
  );

-- REALTIME
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER TABLE public.conversations REPLICA IDENTITY FULL;
ALTER TABLE public.messages REPLICA IDENTITY FULL;
