DROP INDEX IF EXISTS public.dashboards_creator_hash_created_idx;
DROP INDEX IF EXISTS public.dashboards_creator_hash_status_idx;
ALTER TABLE public.dashboards DROP COLUMN IF EXISTS creator_hash;