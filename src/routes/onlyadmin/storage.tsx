import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminDeleteStorageObject,
  adminListStorageObjects,
  adminStorageOverview,
  adminStoragePolicyCheck,
} from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

export const Route = createFileRoute("/onlyadmin/storage")({
  head: () => ({
    meta: [
      { title: "Admin — Storage" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: StoragePage,
});

function bytes(n?: number | null) {
  const value = n ?? 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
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

function StoragePage() {
  const qc = useQueryClient();
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [prefix, setPrefix] = useState("");
  const [page, setPage] = useState(0);
  const [deletePath, setDeletePath] = useState<string | null>(null);
  const pageSize = 25;

  const overview = useQuery({
    queryKey: ["admin", "storage", "overview"],
    queryFn: () => adminStorageOverview(),
    refetchInterval: 30_000,
  });
  const policy = useQuery({
    queryKey: ["admin", "storage", "policy"],
    queryFn: () => adminStoragePolicyCheck(),
    refetchInterval: 30_000,
  });
  const objects = useQuery({
    queryKey: ["admin", "storage", "objects", { q, prefix, page }],
    queryFn: () => adminListStorageObjects({ data: { q, prefix, page, pageSize } }),
  });

  const o = overview.data?.ok ? overview.data : null;
  const checks = policy.data?.ok ? policy.data.checks : [];
  const rows = objects.data?.ok ? objects.data.rows : [];
  const total = objects.data?.ok ? objects.data.count : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "storage"] });

  const deleteMut = useMutation({
    mutationFn: (path: string) => adminDeleteStorageObject({ data: { path, removeMessageAttachment: true } }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success(res.indexed ? "Storage object deleted and message attachment cleared" : "Storage object deleted");
        refresh();
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
      setDeletePath(null);
    },
  });

  const allowedTypes = useMemo(() => {
    const raw = o?.limits.allowedFileTypes;
    if (Array.isArray(raw)) return raw.join(", ");
    if (typeof raw === "string") return raw;
    return "—";
  }, [o]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Storage</h1>
          <p className="text-sm text-muted-foreground">
            Monitor the private chat-files bucket, attachment index, and file consistency.
          </p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={overview.isFetching || objects.isFetching}>
          Refresh
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Stat label="Indexed files" value={o?.indexed.files ?? "—"} hint={o ? bytes(o.indexed.bytes) : undefined} />
        <Stat label="Bucket objects" value={o?.storage.files ?? "—"} hint={o ? bytes(o.storage.bytes) : undefined} />
        <Stat label="Missing objects" value={o?.consistency.missingObjects ?? "—"} />
        <Stat label="Unindexed objects" value={o?.consistency.unindexedObjects ?? "—"} />
        <Stat label="Max upload" value={o ? bytes(o.limits.appMaxFileSizeBytes) : "—"} hint={`${o?.limits.maxUploadsPerHour ?? "—"}/hour`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bucket policy check</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {checks.map((check) => (
              <div key={check.key} className="flex items-start justify-between gap-4 rounded-xl border border-border/60 p-3">
                <div>
                  <div className="text-sm font-medium">{check.label}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{check.detail}</div>
                </div>
                <span className={check.ok ? "text-sm text-emerald-400" : "text-sm text-destructive"}>
                  {check.ok ? "Pass" : "Needs review"}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Configuration</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-border/60 p-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Bucket visibility</div>
              <div className="mt-1 font-medium">{o?.bucket ? (o.bucket.public ? "Public" : "Private") : "—"}</div>
            </div>
            <div className="rounded-xl border border-border/60 p-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Settings max size</div>
              <div className="mt-1 font-medium">{bytes(o?.limits.settingsMaxFileSizeBytes)}</div>
            </div>
            <div className="rounded-xl border border-border/60 p-3 sm:col-span-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Allowed file types</div>
              <div className="mt-1 break-words font-medium">{allowedTypes}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top file types</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(o?.byType ?? []).map((item) => (
              <div key={item.type} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-muted-foreground">{item.type}</span>
                <span className="font-medium tabular-nums">{item.count} · {bytes(item.bytes)}</span>
              </div>
            ))}
            {o && o.byType.length === 0 ? <p className="text-sm text-muted-foreground">No indexed files yet.</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Largest indexed files</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(o?.largestFiles ?? []).map((file) => (
              <div key={file.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-muted-foreground">{file.attachment_name ?? file.attachment_path}</span>
                <span className="font-medium tabular-nums">{bytes(file.attachment_size)}</span>
              </div>
            ))}
            {o && o.largestFiles.length === 0 ? <p className="text-sm text-muted-foreground">No indexed files yet.</p> : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Object explorer</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
              setPage(0);
            }}
          >
            <div className="w-72">
              <label className="mb-1 block text-xs text-muted-foreground">Search path, file, dashboard, chat</label>
              <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search storage…" />
            </div>
            <div className="w-72">
              <label className="mb-1 block text-xs text-muted-foreground">Prefix</label>
              <Input
                value={prefix}
                onChange={(e) => {
                  setPrefix(e.target.value.trim().replace(/^\/+|\/+$/g, ""));
                  setPage(0);
                }}
                placeholder="dashboard/chat/role"
              />
            </div>
            <Button type="submit">Search</Button>
            <Button type="button" variant="ghost" onClick={() => { setQInput(""); setQ(""); setPrefix(""); setPage(0); }}>
              Clear
            </Button>
          </form>

          {objects.data?.ok && objects.data.scanLimited ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
              Storage scan reached the safety limit. Narrow with a prefix for deeper inspection.
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Path</th>
                  <th className="py-2 pr-3">Size</th>
                  <th className="py-2 pr-3">Indexed</th>
                  <th className="py-2 pr-3">Dashboard</th>
                  <th className="py-2 pr-3">Updated</th>
                  <th className="py-2 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.path} className="border-t border-border/60 align-top">
                    <td className="max-w-xl truncate py-2 pr-3 font-mono text-xs">{row.path}</td>
                    <td className="py-2 pr-3 tabular-nums">{bytes(row.size || row.message?.attachment_size)}</td>
                    <td className="py-2 pr-3">{row.indexed ? "Yes" : "No"}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{row.message?.dashboard_id ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{fmt(row.updatedAt)}</td>
                    <td className="py-2 pr-3 text-right">
                      <Button size="sm" variant="destructive" onClick={() => setDeletePath(row.path)}>
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
                {!objects.isLoading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      No storage objects match.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Page {page + 1} of {totalPages} · {total} objects</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={!!deletePath} onOpenChange={(open) => !open && setDeletePath(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this storage object?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the file from the private bucket and clears its message attachment metadata if indexed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="break-all rounded-md bg-muted p-3 font-mono text-xs">{deletePath}</div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deletePath && deleteMut.mutate(deletePath)} disabled={deleteMut.isPending}>
              Delete file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
