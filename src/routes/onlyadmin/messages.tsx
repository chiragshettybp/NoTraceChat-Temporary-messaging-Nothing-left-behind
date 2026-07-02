import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminListMessages,
  adminDeleteMessage,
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

export const Route = createFileRoute("/onlyadmin/messages")({
  head: () => ({
    meta: [
      { title: "Admin — Messages" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: MessagesPage,
});

type SenderFilter = "all" | "host" | "anon";
type AttachmentFilter = "any" | "with" | "without";

function fmt(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function MessagesPage() {
  const qc = useQueryClient();
  const [sender, setSender] = useState<SenderFilter>("all");
  const [attachment, setAttachment] = useState<AttachmentFilter>("any");
  const [dashboardId, setDashboardId] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: [
      "admin",
      "messages",
      { sender, attachment, dashboardId, conversationId, search, page },
    ],
    queryFn: () =>
      adminListMessages({
        data: {
          sender,
          hasAttachment:
            attachment === "any" ? undefined : attachment === "with",
          dashboardId: dashboardId || null,
          conversationId: conversationId || null,
          search: search || null,
          page,
          pageSize,
        },
      }),
  });

  const rows = useMemo(
    () => (listQuery.data && listQuery.data.ok ? listQuery.data.rows : []),
    [listQuery.data],
  );
  const total = listQuery.data && listQuery.data.ok ? listQuery.data.total : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "messages"] });

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminDeleteMessage({ data: { id } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("Message deleted");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setConfirmDelete(null);
    },
  });

  const reset = () => {
    setSender("all");
    setAttachment("any");
    setDashboardId("");
    setConversationId("");
    setSearch("");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
        <p className="text-sm text-muted-foreground">
          Search, inspect, and remove individual messages across all dashboards.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Filters</CardTitle>
          <Button variant="ghost" size="sm" onClick={reset}>
            Clear
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs text-muted-foreground">Body contains</label>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="search body…"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Dashboard ID</label>
            <Input
              value={dashboardId}
              onChange={(e) => {
                setDashboardId(e.target.value.trim());
                setPage(1);
              }}
              placeholder="exact id"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Conversation ID</label>
            <Input
              value={conversationId}
              onChange={(e) => {
                setConversationId(e.target.value.trim());
                setPage(1);
              }}
              placeholder="exact id"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Sender</label>
            <Select value={sender} onValueChange={(v) => { setSender(v as SenderFilter); setPage(1); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="host">Host</SelectItem>
                <SelectItem value="anon">Anon</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Attachment</label>
            <Select value={attachment} onValueChange={(v) => { setAttachment(v as AttachmentFilter); setPage(1); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any</SelectItem>
                <SelectItem value="with">With file</SelectItem>
                <SelectItem value="without">Text only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {listQuery.isLoading ? "Loading…" : `${total} message${total === 1 ? "" : "s"}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Sender</th>
                <th className="py-2 pr-3">Body</th>
                <th className="py-2 pr-3">Attachment</th>
                <th className="py-2 pr-3">Dashboard</th>
                <th className="py-2 pr-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-border/60 align-top">
                  <td className="py-2 pr-3 text-muted-foreground">{fmt(m.created_at)}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={
                        m.sender === "host"
                          ? "rounded-md bg-primary/10 px-1.5 py-0.5 text-xs text-primary"
                          : "rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                      }
                    >
                      {m.sender}
                    </span>
                  </td>
                  <td className="py-2 pr-3 max-w-[420px] whitespace-pre-wrap break-words">
                    {m.body || <span className="text-muted-foreground italic">(empty)</span>}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    {m.attachment_name ? (
                      <>
                        <div className="font-medium">{m.attachment_name}</div>
                        <div className="text-muted-foreground">
                          {m.attachment_type ?? "file"} · {Math.round((m.attachment_size ?? 0) / 1024)} KB
                        </div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">{m.dashboard_id}</td>
                  <td className="py-2 pr-3 text-right">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setConfirmDelete(m.id)}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
              {!listQuery.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-foreground">
                    No messages match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>
              The message and any attached file will be permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && deleteMut.mutate(confirmDelete)}>
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
