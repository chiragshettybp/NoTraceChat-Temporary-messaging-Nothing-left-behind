GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboards TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO service_role;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.dashboards FROM anon, authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.conversations FROM anon, authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.messages FROM anon, authenticated;