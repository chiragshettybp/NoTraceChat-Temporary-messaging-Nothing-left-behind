import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { adminLogin, adminMe } from "@/lib/admin.functions";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/onlyadmin/login")({
  head: () => ({
    meta: [
      { title: "Admin Sign In" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await adminLogin({ data: { email: email.trim(), pin } });
      if (!res.ok) {
        if (res.error === "TOO_MANY_ATTEMPTS")
          setError(`Too many attempts. Try again in ${Math.ceil((res.retryAfter ?? 900) / 60)} min.`);
        else if (res.error === "ACCOUNT_LOCKED") setError("Account locked. Try again later.");
        else setError("Invalid email or PIN.");
        setBusy(false);
        return;
      }
      // Prime the session probe cache so the layout guard doesn't bounce us back.
      const me = await adminMe();
      qc.setQueryData(["admin", "me"], me);
      navigate({ to: "/onlyadmin", replace: true });
    } catch (err) {
      console.error(err);
      setError("Sign in failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm border-border/60 bg-card/60 backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="text-lg">Admin sign in</CardTitle>
          <p className="text-xs text-muted-foreground">
            Restricted area. Authorized personnel only.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-email">Email</Label>
              <Input
                id="admin-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-pin">6-digit PIN</Label>
              <Input
                id="admin-pin"
                inputMode="numeric"
                autoComplete="current-password"
                pattern="\d{6}"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={busy}
              />
            </div>
            {error && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}
            <Button type="submit" disabled={busy || pin.length !== 6 || !email}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
