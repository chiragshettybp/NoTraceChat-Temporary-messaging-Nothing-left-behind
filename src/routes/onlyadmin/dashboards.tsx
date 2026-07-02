import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminListDashboards,
  adminExtendDashboard,
  adminForceExpireDashboard,
  adminDeleteDashboard,
  adminResetDashboardPin,
} from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/dashboards")({
  head: () => ({
    meta: [
      { title: "Admin — Dashboards" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DashboardsPage,
});

type StatusFilter = "all" | "active" | "expired" | "revoked";

function formatDate(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function timeLeft(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d`;
}

function DashboardsPage() {
  const qc = useQueryClient();
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const query = useQuery({
    queryKey: ["admin", "dashboards", { q, status, page }],
    queryFn: () => adminListDashboards({ data: { q, status, page, pageSize } }),
    refetchInterval: 15_000,
  });

  const rows = query.data && query.data.ok ? query.data.rows : [];
  const total = query.data && query.data.ok ? query.data.total : 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "dashboards"] });

  const extendMut = useMutation({
    mutationFn: (id: string) => adminExtendDashboard({ data: { id, minutes: 60 } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Extended by 60 minutes");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
    },
  });

  const expireMut = useMutation({
    mutationFn: (id: string) => adminForceExpireDashboard({ data: { id } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Dashboard revoked");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
    },
  });

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const deleteMut = useMutation({
    mutationFn: (id: string) => adminDeleteDashboard({ data: { id, confirm: true } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Dashboard deleted");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setDeleteTarget(null);
    },
  });

  const [newPin, setNewPin] = useState<{ id: string; pin: string } | null>(null);
  const resetPinMut = useMutation({
    mutationFn: (id: string) => adminResetDashboardPin({ data: { id } }),
    onSuccess: (res, id) => {
      if (res.ok) setNewPin({ id, pin: res.pin });
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
    },
  });

  const showingRange = useMemo(() => {
    if (total === 0) return "0";
    const from = page * pageSize + 1;
    const to = Math.min(total, from + rows.length - 1);
    return `${from}–${to} of ${total}`;
  }, [page, pageSize, rows.length, total]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboards</h1>
        <p className="text-sm text-muted-foreground">
          Manage every host dashboard. Actions are audited.
        </p>
      </div>

      <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(0);
              setQ(qInput.trim());
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                placeholder="Search by dashboard ID, chat code, or company"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-48">
              <Select
                value={status}
                onValueChange={(v) => {
                  setStatus(v as StatusFilter);
                  setPage(0);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                  <SelectItem value="revoked">Revoked</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit">Search</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
        <CardHeader className="flex-row items-center justify-between pb-3">
          <CardTitle className="text-sm font-medium">
            {query.isLoading ? "Loading…" : `${showingRange}`}
          </CardTitle>
          <div className="flex items-center gap-2 text-xs">
            <Button
              variant="ghost"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Prev
            </Button>
            <span className="text-muted-foreground">
              {page + 1} / {pageCount}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={page + 1 >= pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="min-w-full text-sm">
            <thead className="border-b border-border/60 bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left">Dashboard</th>
                <th className="px-4 py-2 text-left">Company</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-right">Chats</th>
                <th className="px-4 py-2 text-left">Created</th>
                <th className="px-4 py-2 text-left">Expires</th>
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const expired = new Date(r.expires_at).getTime() <= Date.now();
                return (
                  <tr key={r.dashboard_id} className="border-b border-border/40 hover:bg-accent/30">
                    <td className="px-4 py-2 font-mono text-xs">
                      <div className="font-medium text-foreground">{r.dashboard_id}</div>
                      <div className="text-muted-foreground">code: {r.public_chat_code}</div>
                    </td>
                    <td className="px-4 py-2">{r.company_name ?? "—"}</td>
                    <td className="px-4 py-2">
                      <span
                        className={
                          "inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                          (r.status === "active" && !expired
                            ? "bg-emerald-500/10 text-emerald-400"
                            : r.status === "revoked"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-muted text-muted-foreground")
                        }
                      >
                        {expired && r.status === "active" ? "expired" : r.status}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.chat_count}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">
                      {formatDate(r.created_at)}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      <div>{formatDate(r.expires_at)}</div>
                      <div className="text-muted-foreground">{timeLeft(r.expires_at)}</div>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={extendMut.isPending}
                          onClick={() => extendMut.mutate(r.dashboard_id)}
                        >
                          +60m
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={resetPinMut.isPending}
                          onClick={() => resetPinMut.mutate(r.dashboard_id)}
                        >
                          Reset PIN
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={r.status !== "active" || expireMut.isPending}
                          onClick={() => expireMut.mutate(r.dashboard_id)}
                        >
                          Revoke
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(r.dashboard_id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!query.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No dashboards match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete dashboard permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the dashboard, all its conversations, messages, and uploaded files.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMut.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMut.isPending}
              onClick={() => deleteTarget && deleteMut.mutate(deleteTarget)}
            >
              {deleteMut.isPending ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!newPin} onOpenChange={(o) => !o && setNewPin(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>New PIN generated</AlertDialogTitle>
            <AlertDialogDescription>
              Share this PIN with the host once — it will not be shown again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-md border border-border bg-muted/30 px-4 py-3 text-center font-mono text-2xl tracking-widest">
            {newPin?.pin}
          </div>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setNewPin(null)}>Done</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
