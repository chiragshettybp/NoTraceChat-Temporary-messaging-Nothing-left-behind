import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminGetSystemSettings,
  adminSystemHealth,
  adminUpdateSystemSettings,
} from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/system")({
  head: () => ({
    meta: [
      { title: "Admin — System" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SystemPage,
});

type SettingsForm = {
  platform_name: string;
  maintenance_mode: boolean;
  default_dashboard_duration_seconds: number;
  max_dashboard_duration_seconds: number;
  max_file_size_bytes: number;
  allowed_file_types: string;
  cleanup_schedule_minutes: number;
};

function bytes(n?: number | null) {
  const value = n ?? 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function duration(seconds?: number | null) {
  const value = seconds ?? 0;
  if (value < 3600) return `${Math.round(value / 60)} min`;
  if (value < 86_400) return `${Math.round(value / 3600)} hr`;
  return `${Math.round(value / 86_400)} day${Math.round(value / 86_400) === 1 ? "" : "s"}`;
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

function SystemPage() {
  const qc = useQueryClient();
  const health = useQuery({
    queryKey: ["admin", "system", "health"],
    queryFn: () => adminSystemHealth(),
    refetchInterval: 20_000,
  });
  const settings = useQuery({
    queryKey: ["admin", "system", "settings"],
    queryFn: () => adminGetSystemSettings(),
  });
  const [form, setForm] = useState<SettingsForm | null>(null);

  useEffect(() => {
    if (!settings.data?.ok || !settings.data.row) return;
    const row = settings.data.row;
    const allowed = Array.isArray(row.allowed_file_types)
      ? row.allowed_file_types.map(String).join("\n")
      : typeof row.allowed_file_types === "string"
        ? row.allowed_file_types
        : "image/*\napplication/pdf\ntext/*";
    setForm({
      platform_name: row.platform_name,
      maintenance_mode: row.maintenance_mode,
      default_dashboard_duration_seconds: row.default_dashboard_duration_seconds,
      max_dashboard_duration_seconds: row.max_dashboard_duration_seconds,
      max_file_size_bytes: row.max_file_size_bytes,
      allowed_file_types: allowed,
      cleanup_schedule_minutes: row.cleanup_schedule_minutes,
    });
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (payload: SettingsForm) =>
      adminUpdateSystemSettings({
        data: {
          ...payload,
          allowed_file_types: payload.allowed_file_types
            .split(/\n|,/)
            .map((v) => v.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success("System settings updated");
        qc.invalidateQueries({ queryKey: ["admin", "system"] });
        qc.invalidateQueries({ queryKey: ["admin", "storage"] });
      } else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
    },
  });

  const h = health.data?.ok ? health.data : null;
  const m = h?.metrics;
  const checks = h?.checks ?? [];
  const criticalFailed = checks.filter((c) => !c.ok && c.severity === "critical").length;
  const warningFailed = checks.filter((c) => !c.ok && c.severity !== "critical").length;
  const allowedTypes = useMemo(
    () => form?.allowed_file_types.split(/\n|,/).map((v) => v.trim()).filter(Boolean) ?? [],
    [form?.allowed_file_types],
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "system"] });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">System</h1>
          <p className="text-sm text-muted-foreground">
            Health checks, platform configuration, environment readiness, and operational counters.
          </p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={health.isFetching || settings.isFetching}>
          Refresh
        </Button>
      </div>

      <Card className="border-border/60 bg-card/40 backdrop-blur-xl">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm text-muted-foreground">Current system state</div>
            <div className="mt-1 text-3xl font-semibold capitalize tracking-tight">
              {h?.status ?? "Loading"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Generated {fmt(h?.generatedAt)} · Uptime {h?.runtime.uptimeSeconds ? duration(h.runtime.uptimeSeconds) : "—"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-emerald-300">
              {checks.filter((c) => c.ok).length} passed
            </span>
            <span className="rounded-full bg-amber-500/10 px-3 py-1 text-amber-300">
              {warningFailed} warning
            </span>
            <span className="rounded-full bg-destructive/15 px-3 py-1 text-destructive">
              {criticalFailed} critical
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <Stat label="Active dashboards" value={m?.dashboardsActive ?? "—"} hint={`${m?.dashboardsTotal ?? 0} total`} />
        <Stat label="Active chats" value={m?.conversationsActive ?? "—"} hint={`${m?.conversationsActiveRecently ?? 0} active recently`} />
        <Stat label="Messages today" value={m?.messagesToday ?? "—"} hint={`${m?.messagesTotal ?? 0} total`} />
        <Stat label="Indexed files" value={m?.filesIndexed ?? "—"} hint={h?.storage ? `Bucket: ${h.storage.public ? "public" : "private"}` : "—"} />
        <Stat label="Cleanup queue" value={m?.cleanupQueued ?? "—"} hint={`${m?.cleanupFailed ?? 0} failed`} />
        <Stat label="Security events" value={m?.openSecurityEvents ?? "—"} hint="Open events" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Health checks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {checks.map((check) => (
              <div key={check.key} className="flex items-start justify-between gap-4 rounded-xl border border-border/60 p-3">
                <div>
                  <div className="text-sm font-medium">{check.label}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{check.detail}</div>
                </div>
                <span className={check.ok ? "text-sm text-emerald-400" : check.severity === "critical" ? "text-sm text-destructive" : "text-sm text-amber-300"}>
                  {check.ok ? "Pass" : check.severity === "critical" ? "Critical" : "Review"}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Environment readiness</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(h?.env ?? []).map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3 text-sm">
                <div>
                  <div className="font-medium">{item.label}</div>
                  <div className="font-mono text-xs text-muted-foreground">{item.key}</div>
                </div>
                <span className={item.ok ? "text-emerald-400" : item.critical ? "text-destructive" : "text-amber-300"}>
                  {item.ok ? "Set" : item.critical ? "Missing" : "Optional"}
                </span>
              </div>
            ))}
            {h?.storage ? (
              <div className="rounded-xl border border-border/60 p-3 text-sm">
                <div className="font-medium">Storage bucket</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {h.storage.name} · {h.storage.public ? "public" : "private"} · limit {bytes(h.storage.fileSizeLimit)}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Platform settings</CardTitle>
        </CardHeader>
        <CardContent>
          {!form ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading settings…</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Platform name</label>
                <Input value={form.platform_name} onChange={(e) => setForm({ ...form, platform_name: e.target.value })} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/60 p-3">
                <div>
                  <div className="text-sm font-medium">Maintenance mode</div>
                  <div className="text-xs text-muted-foreground">Flag the platform as under maintenance for operators.</div>
                </div>
                <Switch checked={form.maintenance_mode} onCheckedChange={(checked) => setForm({ ...form, maintenance_mode: checked })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Default dashboard duration (seconds)</label>
                <Input type="number" min={300} value={form.default_dashboard_duration_seconds} onChange={(e) => setForm({ ...form, default_dashboard_duration_seconds: Number(e.target.value) })} />
                <p className="text-xs text-muted-foreground">Current: {duration(form.default_dashboard_duration_seconds)}</p>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Max dashboard duration (seconds)</label>
                <Input type="number" min={300} value={form.max_dashboard_duration_seconds} onChange={(e) => setForm({ ...form, max_dashboard_duration_seconds: Number(e.target.value) })} />
                <p className="text-xs text-muted-foreground">Current: {duration(form.max_dashboard_duration_seconds)}</p>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Max file size (bytes)</label>
                <Input type="number" min={1024} value={form.max_file_size_bytes} onChange={(e) => setForm({ ...form, max_file_size_bytes: Number(e.target.value) })} />
                <p className="text-xs text-muted-foreground">Current: {bytes(form.max_file_size_bytes)}</p>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Cleanup schedule (minutes)</label>
                <Input type="number" min={1} value={form.cleanup_schedule_minutes} onChange={(e) => setForm({ ...form, cleanup_schedule_minutes: Number(e.target.value) })} />
              </div>
              <div className="space-y-1 md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Allowed file types</label>
                <Textarea
                  value={form.allowed_file_types}
                  onChange={(e) => setForm({ ...form, allowed_file_types: e.target.value })}
                  rows={4}
                  placeholder="image/*&#10;application/pdf&#10;text/*"
                />
                <p className="text-xs text-muted-foreground">
                  {allowedTypes.length} type{allowedTypes.length === 1 ? "" : "s"} configured. Use one per line or comma-separated values.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 md:col-span-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (settings.data?.ok) settings.refetch();
                  }}
                >
                  Reset
                </Button>
                <Button onClick={() => save.mutate(form)} disabled={save.isPending}>
                  {save.isPending ? "Saving…" : "Save settings"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
