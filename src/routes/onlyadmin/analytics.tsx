import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminAnalytics } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/onlyadmin/analytics")({
  head: () => ({
    meta: [
      { title: "Admin — Analytics" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AnalyticsPage,
});

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight">{value}</div>
      </CardContent>
    </Card>
  );
}

function AnalyticsPage() {
  const [days, setDays] = useState(14);
  const q = useQuery({
    queryKey: ["admin", "analytics", days],
    queryFn: () => adminAnalytics({ data: { days } }),
  });

  const data = q.data?.ok ? q.data : null;
  const max = data
    ? Math.max(1, ...data.series.map((s) => Math.max(s.messages, s.conversations, s.dashboards)))
    : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Volume across dashboards, conversations, and messages.
          </p>
        </div>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="14">Last 14 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="60">Last 60 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Dashboards" value={data.totals.dashboards} />
            <Stat label="Conversations" value={data.totals.conversations} />
            <Stat label="Closed" value={data.totals.closedConversations} />
            <Stat label="Messages" value={data.totals.messages} />
            <Stat label="Attachments" value={fmtBytes(data.totals.bytes)} />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Daily activity</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-md border border-border/60">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Day</th>
                      <th className="px-3 py-2 text-right">Dashboards</th>
                      <th className="px-3 py-2 text-right">Conversations</th>
                      <th className="px-3 py-2 text-right">Messages</th>
                      <th className="px-3 py-2 text-left">Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.series.map((s) => (
                      <tr key={s.day} className="border-t border-border/60">
                        <td className="px-3 py-2 font-mono text-xs">{s.day}</td>
                        <td className="px-3 py-2 text-right">{s.dashboards}</td>
                        <td className="px-3 py-2 text-right">{s.conversations}</td>
                        <td className="px-3 py-2 text-right">{s.messages}</td>
                        <td className="px-3 py-2">
                          <div className="h-2 w-full rounded bg-muted">
                            <div
                              className="h-2 rounded bg-primary"
                              style={{ width: `${(s.messages / max) * 100}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>
      )}
    </div>
  );
}
