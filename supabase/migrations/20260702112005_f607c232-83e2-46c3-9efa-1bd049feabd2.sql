ALTER TABLE public.messages ADD CONSTRAINT messages_body_length_check CHECK (length(body) <= 4000) NOT VALID;
ALTER TABLE public.messages VALIDATE CONSTRAINT messages_body_length_check;
CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON public.messages (conversation_id, created_at DESC);