import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminListFiles,
  adminSignFileDownload,
  adminDeleteFile,
} from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

export const Route = createFileRoute("/onlyadmin/files")({
  head: () => ({
    meta: [
      { title: "Admin — Files" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: FilesPage,
});

function fmt(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function humanSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function FilesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [dashboardId, setDashboardId] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["admin", "files", { search, dashboardId, page }],
    queryFn: () =>
      adminListFiles({
        data: {
          search: search || null,
          dashboardId: dashboardId || null,
          conversationId: null,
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
  const totalBytes = listQuery.data && listQuery.data.ok ? listQuery.data.totalBytes : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "files"] });

  const downloadMut = useMutation({
    mutationFn: (id: string) => adminSignFileDownload({ data: { id } }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminDeleteFile({ data: { id } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("File removed");
        invalidate();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setConfirmDelete(null);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Files</h1>
        <p className="text-sm text-muted-foreground">
          Every attachment ever uploaded. Signed URLs expire in 60 seconds.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Filters</CardTitle>
          <div className="text-sm text-muted-foreground">
            Storage used (filtered): <span className="font-medium text-foreground">{humanSize(totalBytes)}</span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="w-72">
            <label className="mb-1 block text-xs text-muted-foreground">File name contains</label>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="filename…"
            />
          </div>
          <div className="w-72">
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
          <Button variant="outline" onClick={() => listQuery.refetch()}>Refresh</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {listQuery.isLoading ? "Loading…" : `${total} file${total === 1 ? "" : "s"}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">File</th>
                <th className="py-2 pr-3">Size</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Sender</th>
                <th className="py-2 pr-3">Dashboard</th>
                <th className="py-2 pr-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id} className="border-t border-border/60">
                  <td className="py-2 pr-3 text-muted-foreground">{fmt(f.created_at)}</td>
                  <td className="py-2 pr-3 font-medium">{f.attachment_name}</td>
                  <td className="py-2 pr-3">{humanSize(f.attachment_size ?? 0)}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{f.attachment_type ?? "—"}</td>
                  <td className="py-2 pr-3">{f.sender}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{f.dashboard_id}</td>
                  <td className="py-2 pr-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => downloadMut.mutate(f.id)}
                        disabled={downloadMut.isPending}
                      >
                        Download
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setConfirmDelete(f.id)}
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
                    No files match.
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
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>
              The file will be removed from storage and its message will be kept without the attachment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && deleteMut.mutate(confirmDelete)}>
              Delete file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
