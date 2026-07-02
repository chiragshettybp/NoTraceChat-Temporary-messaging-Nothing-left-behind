ALTER TABLE public.resumes
  ADD COLUMN IF NOT EXISTS is_ai_generated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source_resume_id uuid NULL,
  ADD COLUMN IF NOT EXISTS company text NULL,
  ADD COLUMN IF NOT EXISTS role text NULL,
  ADD COLUMN IF NOT EXISTS job_description text NULL,
  ADD COLUMN IF NOT EXISTS ats_score integer NULL,
  ADD COLUMN IF NOT EXISTS keyword_match integer NULL,
  ADD COLUMN IF NOT EXISTS optimization_mode text NULL,
  ADD COLUMN IF NOT EXISTS optimization_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_version text NULL,
  ADD COLUMN IF NOT EXISTS resume_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'resumes_source_resume_id_fkey'
  ) THEN
    ALTER TABLE public.resumes
      ADD CONSTRAINT resumes_source_resume_id_fkey
      FOREIGN KEY (source_resume_id) REFERENCES public.resumes(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'resumes_ats_score_range'
  ) THEN
    ALTER TABLE public.resumes
      ADD CONSTRAINT resumes_ats_score_range CHECK (ats_score IS NULL OR (ats_score >= 0 AND ats_score <= 100));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'resumes_keyword_match_range'
  ) THEN
    ALTER TABLE public.resumes
      ADD CONSTRAINT resumes_keyword_match_range CHECK (keyword_match IS NULL OR (keyword_match >= 0 AND keyword_match <= 100));
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resumes TO authenticated;
GRANT ALL ON public.resumes TO service_role;

CREATE INDEX IF NOT EXISTS resumes_user_ai_updated_idx ON public.resumes (user_id, is_ai_generated, updated_at DESC);
CREATE INDEX IF NOT EXISTS resumes_user_source_idx ON public.resumes (user_id, source_resume_id);
CREATE INDEX IF NOT EXISTS resumes_user_company_idx ON public.resumes (user_id, company);
CREATE INDEX IF NOT EXISTS resumes_user_role_idx ON public.resumes (user_id, role);

DROP TRIGGER IF EXISTS touch_resumes_updated_at ON public.resumes;
CREATE TRIGGER touch_resumes_updated_at
BEFORE UPDATE ON public.resumes
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();