import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { adminRealtimeOverview } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/onlyadmin/realtime")({
  head: () => ({ meta: [{ title: "Admin — Realtime" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: RealtimePage,
});

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <Card><CardHeader className="pb-2"><CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold tabular-nums">{value}</div>{hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}</CardContent></Card>;
}

function RealtimePage() {
  const q = useQuery({ queryKey: ["admin", "realtime"], queryFn: () => adminRealtimeOverview(), refetchInterval: 10_000 });
  const data = q.data?.ok ? q.data : null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">Realtime</h1><p className="text-sm text-muted-foreground">Live operational counters for dashboard, chat, message, and upload activity.</p></div>
        <Button variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>Refresh</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <Stat label="Status" value={data?.status ?? "—"} />
        <Stat label="Dashboards" value={data?.metrics.activeDashboards ?? "—"} hint="Active" />
        <Stat label="Chats" value={data?.metrics.activeConversations ?? "—"} hint={`${data?.metrics.activeRecently ?? 0} recent`} />
        <Stat label="Messages" value={data?.metrics.messagesLast5Min ?? "—"} hint="Last 5 minutes" />
        <Stat label="Uploads" value={data?.metrics.uploadsLastHour ?? "—"} hint="Last hour" />
        <Stat label="Security" value={data?.metrics.openSecurityEvents ?? "—"} hint="Open events" />
      </div>
      <Card><CardHeader><CardTitle className="text-base">Realtime health checks</CardTitle></CardHeader><CardContent className="space-y-2">
        {(data?.checks ?? []).map((check) => <div key={check.key} className="flex items-start justify-between gap-4 rounded-xl border border-border/60 p-3"><div><div className="text-sm font-medium">{check.label}</div><div className="mt-1 text-xs text-muted-foreground">{check.detail}</div></div><span className={check.ok ? "text-sm text-emerald-400" : "text-sm text-amber-300"}>{check.ok ? "Pass" : "Review"}</span></div>)}
      </CardContent></Card>
    </div>
  );
}