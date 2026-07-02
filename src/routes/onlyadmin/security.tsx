import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminListSecurityEvents, adminReviewSecurityEvent } from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/security")({
  head: () => ({ meta: [{ title: "Admin — Security" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: SecurityPage,
});

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function SecurityPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "open" | "reviewed" | "dismissed">("open");
  const [severity, setSeverity] = useState<"all" | "info" | "warning" | "critical">("all");
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const events = useQuery({
    queryKey: ["admin", "security-events", { q, status, severity, page }],
    queryFn: () => adminListSecurityEvents({ data: { q, status, severity, page, pageSize } }),
  });
  const rows = events.data?.ok ? events.data.rows : [];
  const total = events.data?.ok ? events.data.count : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const review = useMutation({
    mutationFn: (payload: { id: string; status: "reviewed" | "dismissed" | "open" }) =>
      adminReviewSecurityEvent({ data: payload }),
    onSuccess: (res) => {
      if (res.ok) toast.success("Security event updated");
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      qc.invalidateQueries({ queryKey: ["admin", "security-events"] });
      qc.invalidateQueries({ queryKey: ["admin", "system"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Security</h1>
          <p className="text-sm text-muted-foreground">Review abuse signals, suspicious activity, and operational security events.</p>
        </div>
        <Button variant="outline" onClick={() => events.refetch()} disabled={events.isFetching}>Refresh</Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Event queue</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search event, IP, dashboard…" className="max-w-xs" />
            <Select value={status} onValueChange={(v) => { setStatus(v as typeof status); setPage(0); }}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All status</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="reviewed">Reviewed</SelectItem>
                <SelectItem value="dismissed">Dismissed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={severity} onValueChange={(v) => { setSeverity(v as typeof severity); setPage(0); }}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All severity</SelectItem>
                <SelectItem value="info">Info</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto rounded-md border border-border/60">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th className="px-3 py-2 text-left">When</th><th className="px-3 py-2 text-left">Severity</th><th className="px-3 py-2 text-left">Kind</th><th className="px-3 py-2 text-left">Message</th><th className="px-3 py-2 text-left">Target</th><th className="px-3 py-2 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {rows.map((event) => (
                  <tr key={event.id} className="border-t border-border/60 align-top">
                    <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(event.created_at)}</td>
                    <td className="px-3 py-2"><span className="rounded bg-muted px-2 py-0.5 text-xs capitalize">{event.severity}</span></td>
                    <td className="px-3 py-2 font-mono text-xs">{event.kind}</td>
                    <td className="max-w-xl px-3 py-2">{event.message}</td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{event.ip ?? event.dashboard_id ?? event.conversation_id ?? "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        {event.status !== "reviewed" ? <Button size="sm" variant="outline" onClick={() => review.mutate({ id: event.id, status: "reviewed" })}>Review</Button> : null}
                        {event.status !== "dismissed" ? <Button size="sm" variant="ghost" onClick={() => review.mutate({ id: event.id, status: "dismissed" })}>Dismiss</Button> : null}
                        {event.status !== "open" ? <Button size="sm" variant="ghost" onClick={() => review.mutate({ id: event.id, status: "open" })}>Reopen</Button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {!events.isLoading && rows.length === 0 ? <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No security events match.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Page {page + 1} of {totalPages} · {total} events</span>
            <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button><Button size="sm" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
