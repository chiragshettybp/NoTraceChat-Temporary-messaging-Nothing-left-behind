import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { adminChangePin, adminProfile } from "@/lib/admin.functions";
import { adminErrorMessage, adminRequiredRole } from "@/lib/admin-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export const Route = createFileRoute("/onlyadmin/profile")({
  head: () => ({ meta: [{ title: "Admin — Profile" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: ProfilePage,
});

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function ProfilePage() {
  const profile = useQuery({ queryKey: ["admin", "profile"], queryFn: () => adminProfile() });
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const p = profile.data?.ok ? profile.data.profile : null;
  const change = useMutation({
    mutationFn: () => adminChangePin({ data: { currentPin, newPin } }),
    onSuccess: (res) => {
      if (res.ok) { toast.success("Admin PIN changed"); setCurrentPin(""); setNewPin(""); setConfirmPin(""); }
      else toast.error(adminErrorMessage(res.error, adminRequiredRole(res)));
    },
  });
  const submit = () => {
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) return toast.error("PINs must be 6 digits");
    if (newPin !== confirmPin) return toast.error("New PIN confirmation does not match");
    change.mutate();
  };
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Profile</h1><p className="text-sm text-muted-foreground">Current admin session and PIN management.</p></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Account</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-border/60 p-3"><div className="text-xs uppercase tracking-wide text-muted-foreground">Email</div><div className="mt-1 font-medium">{p?.email ?? "—"}</div></div>
          <div className="rounded-xl border border-border/60 p-3"><div className="text-xs uppercase tracking-wide text-muted-foreground">Role</div><div className="mt-1 font-medium">{p?.role ?? "—"}</div></div>
          <div className="rounded-xl border border-border/60 p-3"><div className="text-xs uppercase tracking-wide text-muted-foreground">Last login</div><div className="mt-1 font-medium">{fmt(p?.last_login_at)}</div></div>
          <div className="rounded-xl border border-border/60 p-3"><div className="text-xs uppercase tracking-wide text-muted-foreground">Last IP</div><div className="mt-1 font-mono text-xs">{p?.last_login_ip ?? "—"}</div></div>
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Change PIN</CardTitle></CardHeader><CardContent className="space-y-3">
          <Input inputMode="numeric" maxLength={6} value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Current 6-digit PIN" type="password" />
          <Input inputMode="numeric" maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="New 6-digit PIN" type="password" />
          <Input inputMode="numeric" maxLength={6} value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Confirm new PIN" type="password" />
          <div className="flex justify-end"><Button onClick={submit} disabled={change.isPending}>{change.isPending ? "Saving…" : "Save PIN"}</Button></div>
        </CardContent></Card>
      </div>
    </div>
  );
}
