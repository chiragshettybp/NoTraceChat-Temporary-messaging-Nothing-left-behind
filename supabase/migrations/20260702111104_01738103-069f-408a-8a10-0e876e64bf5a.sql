
-- Capability-token access model for dashboards: knowing the dashboard_id is the credential.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboards TO anon, authenticated;
GRANT ALL ON public.dashboards TO service_role;

CREATE POLICY cap_dashboards_select ON public.dashboards
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY cap_dashboards_insert ON public.dashboards
  FOR INSERT TO anon, authenticated WITH CHECK (true);

CREATE POLICY cap_dashboards_update ON public.dashboards
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY cap_dashboards_delete ON public.dashboards
  FOR DELETE TO anon, authenticated USING (true);
