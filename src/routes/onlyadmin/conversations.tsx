import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminListConversations,
  adminGetConversation,
  adminCloseConversation,
  adminDeleteConversation,
  adminExportConversation,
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

export const Route = createFileRoute("/onlyadmin/conversations")({
  head: () => ({
    meta: [
      { title: "Admin — Conversations" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ConversationsPage,
});

type StatusFilter = "all" | "active" | "closed";

function fmt(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function ConversationsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [viewId, setViewId] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["admin", "conversations", { status, search, page }],
    queryFn: () =>
      adminListConversations({
        data: { status, search: search || null, dashboardId: null, page, pageSize },
      }),
  });

  const rows = useMemo(
    () => (listQuery.data && listQuery.data.ok ? listQuery.data.rows : []),
    [listQuery.data],
  );
  const total = listQuery.data && listQuery.data.ok ? listQuery.data.total : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "conversations"] });

  const closeMut = useMutation({
    mutationFn: (id: string) => adminCloseConversation({ data: { id } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Conversation closed");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setConfirmClose(null);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminDeleteConversation({ data: { id } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Conversation deleted");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setConfirmDelete(null);
    },
  });

  const exportMut = useMutation({
    mutationFn: (id: string) => adminExportConversation({ data: { id } }),
    onSuccess: (res, id) => {
      if (!res.ok) {
        toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
        return;
      }
      const blob = new Blob([JSON.stringify(res.export, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `conversation-${id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Conversations</h1>
        <p className="text-sm text-muted-foreground">
          Browse, inspect, close, delete, or export any conversation.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-center gap-3 space-y-0">
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <label className="mb-1 block text-xs text-muted-foreground">Search dashboard ID</label>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="dashboard id contains…"
            />
          </div>
          <div className="w-40">
            <label className="mb-1 block text-xs text-muted-foreground">Status</label>
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as StatusFilter);
                setPage(1);
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={() => listQuery.refetch()}>Refresh</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {listQuery.isLoading ? "Loading…" : `${total} conversation${total === 1 ? "" : "s"}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Dashboard</th>
                <th className="py-2 pr-3">Anon #</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Unread</th>
                <th className="py-2 pr-3">Last activity</th>
                <th className="py-2 pr-3">Created</th>
                <th className="py-2 pr-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border/60">
                  <td className="py-2 pr-3 font-mono text-xs">{r.dashboard_id}</td>
                  <td className="py-2 pr-3">#{r.anon_number}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={
                        r.status === "active"
                          ? "rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-xs text-emerald-500"
                          : "rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                      }
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3">{r.unread_host}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{fmt(r.last_activity)}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{fmt(r.created_at)}</td>
                  <td className="py-2 pr-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setViewId(r.id)}>
                        View
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => exportMut.mutate(r.id)}
                        disabled={exportMut.isPending}
                      >
                        Export
                      </Button>
                      {r.status === "active" && (
                        <Button size="sm" variant="outline" onClick={() => setConfirmClose(r.id)}>
                          Close
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setConfirmDelete(r.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!listQuery.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    No conversations match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <ViewConversationDialog id={viewId} onClose={() => setViewId(null)} />

      <AlertDialog open={!!confirmClose} onOpenChange={(o) => !o && setConfirmClose(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              Both sides will see the conversation as closed. No messages are deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmClose && closeMut.mutate(confirmClose)}
            >
              Close conversation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              All messages and attached files will be permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmDelete && deleteMut.mutate(confirmDelete)}
            >
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ViewConversationDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["admin", "conversation", id],
    queryFn: () => adminGetConversation({ data: { id: id! } }),
    enabled: !!id,
  });

  const open = !!id;
  const data = query.data && query.data.ok ? query.data : null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Conversation detail</DialogTitle>
        </DialogHeader>
        {query.isLoading && (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        )}
        {data && (
          <div className="space-y-4">
            <div className="rounded-md border border-border/60 bg-card/40 p-3 text-xs text-muted-foreground">
              <div>Dashboard: <span className="font-mono">{data.conversation.dashboard_id}</span></div>
              <div>Anon: #{data.conversation.anon_number} · Status: {data.conversation.status}</div>
              <div>Messages: {data.messageCount}</div>
            </div>
            <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-md border border-border/60 p-3">
              {data.messages.map((m) => (
                <div key={m.id} className="text-sm">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {m.sender} · {fmt(m.created_at)}
                  </div>
                  {m.body && <div className="whitespace-pre-wrap">{m.body}</div>}
                  {m.attachment_name && (
                    <div className="text-xs text-muted-foreground">
                      📎 {m.attachment_name} ({m.attachment_type ?? "file"})
                    </div>
                  )}
                </div>
              ))}
              {data.messages.length === 0 && (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  No messages.
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
