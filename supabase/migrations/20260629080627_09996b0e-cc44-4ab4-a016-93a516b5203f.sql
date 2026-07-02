
ALTER TABLE public.resumes ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.resumes ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT 'My Resume';

-- Drop old PK on user_id, make id the PK
ALTER TABLE public.resumes DROP CONSTRAINT IF EXISTS resumes_pkey;
ALTER TABLE public.resumes ADD PRIMARY KEY (id);

CREATE INDEX IF NOT EXISTS resumes_user_id_updated_at_idx ON public.resumes (user_id, updated_at DESC);
