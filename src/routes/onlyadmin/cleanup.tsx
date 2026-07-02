import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminCleanupSummary,
  adminEnqueueCleanup,
  adminListCleanupJobs,
  adminRunCleanupJobs,
  adminVacuumCleanupJobs,
} from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/cleanup")({
  head: () => ({
    meta: [
      { title: "Admin — Cleanup" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CleanupPage,
});

type Target = "expired_dashboards" | "closed_conversations" | "orphan_files" | "expired_ip_blocks";
type Status = "all" | "queued" | "running" | "completed" | "failed";
type Kind =
  | "all"
  | "delete_expired_dashboard"
  | "delete_closed_conversation"
  | "remove_orphan_file"
  | "purge_expired_ip_block";

const TARGETS: Array<{ id: Target; label: string; hint: string }> = [
  {
    id: "expired_dashboards",
    label: "Expired dashboards",
    hint: "Deletes expired/revoked dashboards with their conversations, messages, and files.",
  },
  {
    id: "closed_conversations",
    label: "Closed conversations",
    hint: "Deletes conversations closed beyond the retention window.",
  },
  {
    id: "orphan_files",
    label: "Orphan files",
    hint: "Removes attachment records whose dashboard no longer exists.",
  },
  {
    id: "expired_ip_blocks",
    label: "Expired IP blocks",
    hint: "Purges temporary IP blocks past their expiry time.",
  },
];

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function statusClass(status: string) {
  if (status === "completed") return "bg-emerald-500/10 text-emerald-300";
  if (status === "failed") return "bg-destructive/15 text-destructive";
  if (status === "running") return "bg-blue-500/10 text-blue-300";
  return "bg-muted text-muted-foreground";
}

function CleanupPage() {
  const qc = useQueryClient();
  const [targets, setTargets] = useState<Target[]>(["expired_dashboards", "closed_conversations", "expired_ip_blocks"]);
  const [status, setStatus] = useState<Status>("all");
  const [kind, setKind] = useState<Kind>("all");
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const summary = useQuery({
    queryKey: ["admin", "cleanup", "summary"],
    queryFn: () => adminCleanupSummary(),
    refetchInterval: 15_000,
  });

  const jobs = useQuery({
    queryKey: ["admin", "cleanup", "jobs", { status, kind, page }],
    queryFn: () => adminListCleanupJobs({ data: { status, kind, page, pageSize } }),
    refetchInterval: 15_000,
  });

  const rows = jobs.data?.ok ? jobs.data.rows : [];
  const total = jobs.data?.ok ? jobs.data.count : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const data = summary.data?.ok ? summary.data : null;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "cleanup"] });
    qc.invalidateQueries({ queryKey: ["admin", "overview"] });
  };

  const enqueue = useMutation({
    mutationFn: () => adminEnqueueCleanup({ data: { targets, closedConversationDays: 7 } }),
    onSuccess: (res) => {
      if (res.ok) toast.success(`Queued ${res.inserted} cleanup job${res.inserted === 1 ? "" : "s"}`);
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      refresh();
    },
  });

  const run = useMutation({
    mutationFn: (includeFailed: boolean) => adminRunCleanupJobs({ data: { limit: 25, includeFailed } }),
    onSuccess: (res) => {
      if (res.ok) toast.success(`Processed ${res.processed}: ${res.succeeded} succeeded, ${res.failed} failed`);
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      refresh();
    },
  });

  const vacuum = useMutation({
    mutationFn: () => adminVacuumCleanupJobs({ data: { olderThanDays: 30 } }),
    onSuccess: (res) => {
      if (res.ok) toast.success(`Deleted ${res.deleted} completed cleanup job${res.deleted === 1 ? "" : "s"}`);
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      refresh();
    },
  });

  const queueStats = useMemo(
    () => [
      { label: "Queued", value: data?.queue.queued ?? "—" },
      { label: "Running", value: data?.queue.running ?? "—" },
      { label: "Failed", value: data?.queue.failed ?? "—" },
      { label: "Completed", value: data?.queue.completed ?? "—" },
    ],
    [data],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cleanup & Maintenance</h1>
          <p className="text-sm text-muted-foreground">
            Queue and run safe deletion jobs for expired data, stale records, and temporary blocks.
          </p>
        </div>
        <Button variant="outline" onClick={() => refresh()} disabled={summary.isFetching || jobs.isFetching}>
          Refresh
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Stat label="Expired dashboards" value={data?.candidates.expiredDashboards ?? "—"} />
        <Stat label="Closed conversations" value={data?.candidates.closedConversations ?? "—"} hint="Older than 7 days" />
        <Stat label="Stale active chats" value={data?.candidates.staleActiveConversations ?? "—"} />
        <Stat label="Orphan files" value={data?.candidates.orphanFiles ?? "—"} />
        <Stat label="Attachment volume" value={data ? bytes(data.storage.bytes) : "—"} hint={`${data?.storage.files ?? 0} indexed files`} />
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        {queueStats.map((item) => (
          <Stat key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="text-base">Manual cleanup run</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {TARGETS.map((target) => {
              const checked = targets.includes(target.id);
              return (
                <label
                  key={target.id}
                  className="rounded-xl border border-border/60 bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setTargets((current) =>
                          e.target.checked
                            ? Array.from(new Set([...current, target.id]))
                            : current.filter((id) => id !== target.id),
                        );
                      }}
                      className="h-4 w-4 accent-primary"
                    />
                    {target.label}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{target.hint}</p>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => enqueue.mutate()} disabled={enqueue.isPending || targets.length === 0}>
              Queue selected jobs
            </Button>
            <Button variant="outline" onClick={() => run.mutate(false)} disabled={run.isPending}>
              Run queued jobs
            </Button>
            <Button variant="outline" onClick={() => run.mutate(true)} disabled={run.isPending}>
              Retry failed + queued
            </Button>
            <Button variant="ghost" onClick={() => vacuum.mutate()} disabled={vacuum.isPending}>
              Purge completed jobs older than 30 days
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 gap-3">
          <CardTitle className="text-base">Cleanup queue</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as Status);
                setPage(0);
              }}
            >
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="queued">Queued</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={kind}
              onValueChange={(v) => {
                setKind(v as Kind);
                setPage(0);
              }}
            >
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All job kinds</SelectItem>
                <SelectItem value="delete_expired_dashboard">Expired dashboards</SelectItem>
                <SelectItem value="delete_closed_conversation">Closed conversations</SelectItem>
                <SelectItem value="remove_orphan_file">Orphan files</SelectItem>
                <SelectItem value="purge_expired_ip_block">Expired IP blocks</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Created</th>
                <th className="py-2 pr-3">Kind</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 pr-3">Scheduled</th>
                <th className="py-2 pr-3">Last error</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((job) => (
                <tr key={job.id} className="border-t border-border/60 align-top">
                  <td className="py-2 pr-3 text-xs text-muted-foreground">{fmt(job.created_at)}</td>
                  <td className="py-2 pr-3">
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{job.kind}</code>
                  </td>
                  <td className="max-w-72 truncate py-2 pr-3 font-mono text-xs">{job.target_id}</td>
                  <td className="py-2 pr-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${statusClass(job.status)}`}>{job.status}</span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{job.attempts}</td>
                  <td className="py-2 pr-3 text-xs text-muted-foreground">{fmt(job.scheduled_for)}</td>
                  <td className="max-w-sm py-2 pr-3 text-xs text-destructive">{job.last_error ?? "—"}</td>
                </tr>
              ))}
              {!jobs.isLoading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    No cleanup jobs match.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Page {page + 1} of {totalPages} · {total} jobs
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
