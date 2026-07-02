import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminListAuditLog } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/onlyadmin/logs")({
  head: () => ({ meta: [{ title: "Admin — Logs" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: LogsPage,
});

function fmt(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}

function LogsPage() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const logs = useQuery({ queryKey: ["admin", "logs", { q, action, page }], queryFn: () => adminListAuditLog({ data: { q, action, page, pageSize: 50 } }) });
  const rows = logs.data?.ok ? logs.data.rows : [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Logs</h1><p className="text-sm text-muted-foreground">Raw admin audit stream with action, target, IP, and before/after context.</p></div><Button variant="outline" onClick={() => logs.refetch()} disabled={logs.isFetching}>Refresh</Button></div>
      <Card><CardHeader><CardTitle className="text-base">Audit log</CardTitle></CardHeader><CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2"><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search email / target / IP…" className="max-w-xs" /><Input value={action} onChange={(e) => { setAction(e.target.value); setPage(0); }} placeholder="Action" className="max-w-xs" /></div>
        <div className="overflow-x-auto rounded-md border border-border/60"><table className="w-full text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2 text-left">When</th><th className="px-3 py-2 text-left">Admin</th><th className="px-3 py-2 text-left">Action</th><th className="px-3 py-2 text-left">Target</th><th className="px-3 py-2 text-left">IP</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id} className="border-t border-border/60 align-top"><td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.created_at)}</td><td className="px-3 py-2 text-xs">{r.admin_email ?? "—"}</td><td className="px-3 py-2"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.action}</code></td><td className="px-3 py-2 font-mono text-xs">{r.target_type ? `${r.target_type}:` : ""}{r.target_id ?? ""}</td><td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.ip ?? "—"}</td></tr>)}{!logs.isLoading && rows.length === 0 ? <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No logs match.</td></tr> : null}</tbody></table></div>
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground"><Button size="sm" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button><span>Page {page + 1}</span><Button size="sm" variant="outline" disabled={rows.length < 50} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
      </CardContent></Card>
    </div>
  );
}