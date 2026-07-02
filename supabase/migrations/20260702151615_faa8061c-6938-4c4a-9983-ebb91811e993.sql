ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD COLUMN IF NOT EXISTS attachment_name text,
  ADD COLUMN IF NOT EXISTS attachment_type text,
  ADD COLUMN IF NOT EXISTS attachment_size integer;

DO $$ BEGIN
  ALTER TABLE public.messages
    ADD CONSTRAINT messages_attachment_size_check
    CHECK (attachment_size IS NULL OR (attachment_size >= 0 AND attachment_size <= 10485760))
    NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.messages VALIDATE CONSTRAINT messages_attachment_size_check;

DROP POLICY IF EXISTS chat_files_public_select ON storage.objects;
DROP POLICY IF EXISTS chat_files_public_insert ON storage.objects;
DROP POLICY IF EXISTS chat_files_public_update ON storage.objects;
DROP POLICY IF EXISTS chat_files_public_delete ON storage.objects;

CREATE POLICY chat_files_public_select
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'chat-files');

CREATE POLICY chat_files_public_insert
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'chat-files');

CREATE POLICY chat_files_public_update
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'chat-files')
  WITH CHECK (bucket_id = 'chat-files');

CREATE POLICY chat_files_public_delete
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (bucket_id = 'chat-files');