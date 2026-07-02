import { createFileRoute } from "@tanstack/react-router";

// GET /api/public/health
//
// Returns 200 { status: "ok", checks: {...} } when everything is healthy.
// Returns 503 { status: "degraded", checks: {...} } when any check fails.
//
// Safe for external uptime pingers. Never returns PII, dashboard_ids,
// pin hashes, or row counts that could leak usage. Only booleans + a
// server timestamp + which check failed.

type CheckResult = { ok: boolean; detail?: string };

const CRON_JOB_NAME = "purge-expired-dashboards";
const CRON_MAX_STALENESS_MS = 3 * 60 * 1000; // 3 minutes (job runs every minute)

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const checks: Record<string, CheckResult> = {};

        // 1. DB reachability + 2. cron freshness (single admin client, single query each).
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          // DB check: cheap round-trip to a table we know exists.
          const dbStart = Date.now();
          const { error: dbErr } = await supabaseAdmin
            .from("dashboards")
            .select("dashboard_id", { count: "exact", head: true })
            .limit(1);
          checks.db = dbErr
            ? { ok: false, detail: "query_failed" }
            : { ok: true, detail: `${Date.now() - dbStart}ms` };

          // Cron check: ask cron.job_run_details when the purge job last ran.
          // pg_cron rows live in the cron schema; use an RPC or raw SQL via
          // the admin client. We use a lightweight SQL function to avoid
          // exposing cron internals via PostgREST.
          const { data: cronData, error: cronErr } = await (supabaseAdmin.rpc as unknown as (
            fn: string,
            args: Record<string, unknown>,
          ) => Promise<{ data: string | null; error: unknown }>)(
            "health_cron_last_run",
            { job_name: CRON_JOB_NAME },
          );
          if (cronErr) {
            checks.cron = { ok: false, detail: "rpc_failed" };
          } else if (!cronData) {
            checks.cron = { ok: false, detail: "no_runs_recorded" };
          } else {
            const lastRun = new Date(cronData as string).getTime();
            const age = Date.now() - lastRun;
            checks.cron = age <= CRON_MAX_STALENESS_MS
              ? { ok: true, detail: `${Math.round(age / 1000)}s_ago` }
              : { ok: false, detail: `stale_${Math.round(age / 1000)}s` };
          }
        } catch {
          checks.db ??= { ok: false, detail: "exception" };
          checks.cron ??= { ok: false, detail: "exception" };
        }

        const allOk = Object.values(checks).every((c) => c.ok);
        return new Response(
          JSON.stringify({
            status: allOk ? "ok" : "degraded",
            at: new Date().toISOString(),
            checks,
          }),
          {
            status: allOk ? 200 : 503,
            headers: {
              "content-type": "application/json",
              "cache-control": "no-store",
            },
          },
        );
      },
    },
  },
});
