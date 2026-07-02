import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminListIpRecords,
  adminListIpBlocks,
  adminBlockIp,
  adminUnblockIp,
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/ip-management")({
  head: () => ({
    meta: [
      { title: "Admin — IP Management" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: IpManagementPage,
});

function fmt(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function IpManagementPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"records" | "blocks">("records");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState<"all" | "block" | "shadow" | "temp">("all");
  const [blockDialog, setBlockDialog] = useState<{ ip: string } | null>(null);
  const [form, setForm] = useState({
    ip: "",
    kind: "block" as "block" | "shadow" | "temp",
    reason: "",
    notes: "",
    expiresInHours: "" as string,
  });

  const records = useQuery({
    queryKey: ["admin", "ip-records", { q, page }],
    queryFn: () => adminListIpRecords({ data: { q, page, pageSize: 25, sort: "last_seen" } }),
    enabled: tab === "records",
  });

  const blocks = useQuery({
    queryKey: ["admin", "ip-blocks", { q, page, kind }],
    queryFn: () => adminListIpBlocks({ data: { q, page, kind, pageSize: 25 } }),
    enabled: tab === "blocks",
  });

  const block = useMutation({
    mutationFn: (payload: {
      ip: string;
      kind: "block" | "shadow" | "temp";
      reason?: string | null;
      notes?: string | null;
      expiresInHours?: number | null;
    }) => adminBlockIp({ data: payload }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error(`Block failed: ${adminErrorMessage(r.error, adminRequiredRole(r))}`);
      toast.success("IP blocked");
      setBlockDialog(null);
      setForm({ ip: "", kind: "block", reason: "", notes: "", expiresInHours: "" });
      qc.invalidateQueries({ queryKey: ["admin", "ip-blocks"] });
      qc.invalidateQueries({ queryKey: ["admin", "ip-records"] });
    },
  });

  const unblock = useMutation({
    mutationFn: (ip: string) => adminUnblockIp({ data: { ip } }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error(`Unblock failed: ${adminErrorMessage(r.error, adminRequiredRole(r))}`);
      toast.success("IP unblocked");
      qc.invalidateQueries({ queryKey: ["admin", "ip-blocks"] });
      qc.invalidateQueries({ queryKey: ["admin", "ip-records"] });
    },
  });

  const openBlock = (ip: string) => {
    setForm({ ip, kind: "block", reason: "", notes: "", expiresInHours: "" });
    setBlockDialog({ ip });
  };

  const submitBlock = () => {
    if (!form.ip.trim()) return toast.error("IP required");
    block.mutate({
      ip: form.ip.trim(),
      kind: form.kind,
      reason: form.reason || null,
      notes: form.notes || null,
      expiresInHours: form.expiresInHours ? Number(form.expiresInHours) : null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">IP Management</h1>
          <p className="text-sm text-muted-foreground">
            Inspect visitor IP activity and manage block/shadow/temp lists.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setForm({ ip: "", kind: "block", reason: "", notes: "", expiresInHours: "" });
            setBlockDialog({ ip: "" });
          }}
        >
          Block IP
        </Button>
      </div>

      <div className="flex items-center gap-2 border-b border-border/60">
        {(["records", "blocks"] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setPage(0);
            }}
            className={`px-3 py-2 text-sm capitalize ${
              tab === t
                ? "border-b-2 border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {tab === "records" ? "IP activity" : "Active blocks"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder="Search IP…"
              className="max-w-xs"
            />
            {tab === "blocks" && (
              <Select
                value={kind}
                onValueChange={(v) => {
                  setKind(v as typeof kind);
                  setPage(0);
                }}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All kinds</SelectItem>
                  <SelectItem value="block">Block</SelectItem>
                  <SelectItem value="shadow">Shadow</SelectItem>
                  <SelectItem value="temp">Temp</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="overflow-x-auto rounded-md border border-border/60">
            {tab === "records" ? (
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">IP</th>
                    <th className="px-3 py-2 text-left">Country</th>
                    <th className="px-3 py-2 text-right">Requests</th>
                    <th className="px-3 py-2 text-right">Dashboards</th>
                    <th className="px-3 py-2 text-right">Chats</th>
                    <th className="px-3 py-2 text-right">Files</th>
                    <th className="px-3 py-2 text-left">Last seen</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {records.data?.ok &&
                    records.data.rows.map((r) => (
                      <tr key={r.ip} className="border-t border-border/60">
                        <td className="px-3 py-2 font-mono text-xs">{r.ip}</td>
                        <td className="px-3 py-2">{r.country ?? "—"}</td>
                        <td className="px-3 py-2 text-right">{r.request_count}</td>
                        <td className="px-3 py-2 text-right">{r.dashboards_created}</td>
                        <td className="px-3 py-2 text-right">{r.chats_created}</td>
                        <td className="px-3 py-2 text-right">{r.files_uploaded}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.last_seen)}</td>
                        <td className="px-3 py-2">
                          {r.block ? (
                            <span className="rounded bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
                              {r.block.kind}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">clean</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {r.block ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => unblock.mutate(r.ip)}
                              disabled={unblock.isPending}
                            >
                              Unblock
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" onClick={() => openBlock(r.ip)}>
                              Block
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  {records.data?.ok && records.data.rows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center text-sm text-muted-foreground">
                        No records.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">IP</th>
                    <th className="px-3 py-2 text-left">Kind</th>
                    <th className="px-3 py-2 text-left">Reason</th>
                    <th className="px-3 py-2 text-left">Created</th>
                    <th className="px-3 py-2 text-left">Expires</th>
                    <th className="px-3 py-2 text-left">By</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {blocks.data?.ok &&
                    blocks.data.rows.map((r) => (
                      <tr key={r.id} className="border-t border-border/60">
                        <td className="px-3 py-2 font-mono text-xs">{r.ip}</td>
                        <td className="px-3 py-2 capitalize">{r.kind}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{r.reason ?? "—"}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.created_at)}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.expires_at)}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{r.created_by ?? "—"}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => unblock.mutate(r.ip)}
                            disabled={unblock.isPending}
                          >
                            Unblock
                          </Button>
                        </td>
                      </tr>
                    ))}
                  {blocks.data?.ok && blocks.data.rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
                        No blocks.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
            <Button
              size="sm"
              variant="ghost"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Prev
            </Button>
            <span>Page {page + 1}</span>
            <Button size="sm" variant="ghost" onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!blockDialog} onOpenChange={(o) => !o && setBlockDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Block IP</DialogTitle>
            <DialogDescription>
              Blocked IPs are denied on write paths. Shadow silently drops. Temp expires automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">IP address</label>
              <Input
                value={form.ip}
                onChange={(e) => setForm((f) => ({ ...f, ip: e.target.value }))}
                placeholder="1.2.3.4"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Kind</label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => setForm((f) => ({ ...f, kind: v as typeof form.kind }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="block">Block</SelectItem>
                    <SelectItem value="shadow">Shadow</SelectItem>
                    <SelectItem value="temp">Temp</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Expires (hours, 0 = never)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={form.expiresInHours}
                  onChange={(e) => setForm((f) => ({ ...f, expiresInHours: e.target.value }))}
                  placeholder="0"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Reason</label>
              <Input
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="Abuse / spam / …"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Notes</label>
              <Input
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Internal notes"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBlockDialog(null)}>
              Cancel
            </Button>
            <Button onClick={submitBlock} disabled={block.isPending}>
              {block.isPending ? "Saving…" : "Block IP"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
