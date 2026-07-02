import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminGetRateLimits, adminUpdateRateLimits } from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/rate-limits")({
  head: () => ({
    meta: [
      { title: "Admin — Rate Limits" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: RateLimitsPage,
});

type FormState = {
  id: number;
  requests_per_minute: number;
  requests_per_hour: number;
  burst_limit: number;
  cooldown_seconds: number;
  temp_ban_seconds: number;
  max_dashboards_per_ip: number;
  max_chats_per_ip_per_hour: number;
  max_messages_per_minute: number;
  max_uploads_per_hour: number;
  max_upload_size_bytes: number;
};

const FIELDS: Array<{ key: keyof Omit<FormState, "id">; label: string; hint?: string }> = [
  { key: "requests_per_minute", label: "Requests / minute" },
  { key: "requests_per_hour", label: "Requests / hour" },
  { key: "burst_limit", label: "Burst limit" },
  { key: "cooldown_seconds", label: "Cooldown (seconds)" },
  { key: "temp_ban_seconds", label: "Temp ban (seconds)" },
  { key: "max_dashboards_per_ip", label: "Max dashboards / IP" },
  { key: "max_chats_per_ip_per_hour", label: "Max chats / IP / hour" },
  { key: "max_messages_per_minute", label: "Max messages / minute" },
  { key: "max_uploads_per_hour", label: "Max uploads / hour" },
  { key: "max_upload_size_bytes", label: "Max upload size (bytes)" },
];

function RateLimitsPage() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "rate-limits"],
    queryFn: () => adminGetRateLimits(),
  });

  const [form, setForm] = useState<FormState | null>(null);

  useEffect(() => {
    if (query.data?.ok && query.data.row) {
      setForm(query.data.row as FormState);
    }
  }, [query.data]);

  const save = useMutation({
    mutationFn: (payload: FormState) => adminUpdateRateLimits({ data: payload }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error(`Save failed: ${adminErrorMessage(r.error, adminRequiredRole(r))}`);
      toast.success("Rate limits updated");
      qc.invalidateQueries({ queryKey: ["admin", "rate-limits"] });
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Rate Limits</h1>
        <p className="text-sm text-muted-foreground">
          Tune platform-wide abuse thresholds. Changes take effect immediately.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Global configuration</CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading || !form ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{f.label}</label>
                  <Input
                    type="number"
                    min={0}
                    value={form[f.key]}
                    onChange={(e) =>
                      setForm((s) => (s ? { ...s, [f.key]: Number(e.target.value) } : s))
                    }
                  />
                </div>
              ))}
              <div className="md:col-span-2 flex items-center justify-end gap-2 pt-2">
                <Button
                  variant="ghost"
                  onClick={() => query.data?.ok && query.data.row && setForm(query.data.row as FormState)}
                >
                  Reset
                </Button>
                <Button
                  onClick={() => form && save.mutate(form)}
                  disabled={save.isPending}
                >
                  {save.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
