import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { adminOverview } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/onlyadmin/")({
  head: () => ({
    meta: [
      { title: "Admin Overview" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: OverviewPage,
});

type MetricKey =
  | "activeDashboards"
  | "activeConversations"
  | "messagesToday"
  | "filesUploaded"
  | "expiredToday"
  | "closedToday"
  | "cleanupQueue"
  | "failedCleanup"
  | "blockedIps";

const CARDS: Array<{ key: MetricKey; label: string; hint?: string }> = [
  { key: "activeDashboards", label: "Active Dashboards" },
  { key: "activeConversations", label: "Active Conversations" },
  { key: "messagesToday", label: "Messages Today" },
  { key: "filesUploaded", label: "Files Uploaded Today" },
  { key: "expiredToday", label: "Expired Today" },
  { key: "closedToday", label: "Closed Conversations Today" },
  { key: "cleanupQueue", label: "Cleanup Queue" },
  { key: "failedCleanup", label: "Failed Cleanup Jobs" },
  { key: "blockedIps", label: "Blocked IPs" },
];

function OverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => adminOverview(),
    refetchInterval: 10_000,
  });

  const metrics = data && data.ok ? data.metrics : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-muted-foreground">
          Live platform metrics. Auto-refreshes every 10 seconds.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Failed to load metrics.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {CARDS.map((c) => (
          <Card key={c.key} className="border-border/60 bg-card/40 backdrop-blur-xl">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {c.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tabular-nums">
                {isLoading || !metrics ? "—" : metrics[c.key].toLocaleString()}
              </div>
            </CardContent>
          </Card>
        ))}
        <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Server Health
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="text-sm font-medium">
                {metrics ? "Operational" : "Checking…"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Additional cards (bandwidth, realtime connections, rate limits, storage
        usage, etc.) come online in later phases as their sources are wired up.
      </p>
    </div>
  );
}
