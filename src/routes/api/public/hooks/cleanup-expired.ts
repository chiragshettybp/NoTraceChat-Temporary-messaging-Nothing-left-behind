import { createFileRoute } from "@tanstack/react-router";
import { cleanupExpiredDashboards } from "@/lib/dashboards.functions";

// Scheduled sweep: purge storage + DB for expired/inactive dashboards and
// orphaned storage prefixes. Wire pg_cron to POST here every few minutes.
// The prefix `/api/public/` bypasses auth on published sites; the handler
// exposes only aggregate counts (no PII), so no signature is required.
export const Route = createFileRoute("/api/public/hooks/cleanup-expired")({
  server: {
    handlers: {
      POST: async () => {
        try {
          const result = await cleanupExpiredDashboards();
          return new Response(JSON.stringify(result), {
            headers: { "Content-Type": "application/json" },
          });
        } catch (err) {
          console.error("[cleanup-expired] failed", err);
          return new Response(
            JSON.stringify({ ok: false, error: (err as Error).message }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
      },
      GET: async () => {
        // Convenience for manual runs / uptime pings.
        const result = await cleanupExpiredDashboards();
        return new Response(JSON.stringify(result), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
