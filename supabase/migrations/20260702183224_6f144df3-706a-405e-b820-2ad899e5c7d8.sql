DO $$
BEGIN
  CREATE TYPE public.admin_role AS ENUM ('super_admin', 'moderator', 'readonly', 'support');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.admin_users
  ALTER COLUMN role DROP DEFAULT;

ALTER TABLE public.admin_users
  ALTER COLUMN role TYPE public.admin_role USING role::public.admin_role;

ALTER TABLE public.admin_users
  ALTER COLUMN role SET DEFAULT 'super_admin'::public.admin_role;

CREATE OR REPLACE FUNCTION public.has_admin_role(_admin_id uuid, _role public.admin_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = _admin_id
      AND role = _role
  );
$$;

REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM anon;
REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.has_admin_role(uuid, public.admin_role) TO service_role;