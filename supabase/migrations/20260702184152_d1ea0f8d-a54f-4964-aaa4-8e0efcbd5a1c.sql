CREATE OR REPLACE FUNCTION public.has_admin_role(_admin_id uuid, _role public.admin_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ranks(role, rank) AS (
    VALUES
      ('readonly'::public.admin_role, 0),
      ('support'::public.admin_role, 1),
      ('moderator'::public.admin_role, 2),
      ('super_admin'::public.admin_role, 3)
  )
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    JOIN ranks actual ON actual.role = au.role
    JOIN ranks required ON required.role = _role
    WHERE au.id = _admin_id
      AND actual.rank >= required.rank
  );
$$;

REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM anon;
REVOKE ALL ON FUNCTION public.has_admin_role(uuid, public.admin_role) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.has_admin_role(uuid, public.admin_role) TO service_role;