import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { KeyRound, Eye, EyeOff, Loader2, AlertCircle, ShieldCheck } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { unlockDashboard } from "@/lib/dashboards.functions";

const ID_REGEX = /^(?:[1-9A-HJ-NP-Za-km-z]{8,64}|[A-Za-z0-9]{6})$/;

export const Route = createFileRoute("/unlock")({
  head: () => ({
    meta: [
      { title: "Unlock Dashboard — NoTraceChat" },
      { name: "description", content: "Return to your active temporary dashboard using your Dashboard ID and 8-digit PIN." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: UnlockPage,
});

function UnlockPage() {
  const router = useRouter();
  const unlock = useServerFn(unlockDashboard);

  const [dashboardId, setDashboardId] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const idTrimmed = dashboardId.trim();
  const idValid = ID_REGEX.test(idTrimmed);
  const idInvalidShown = dashboardId.length > 0 && !idValid;
  const pinValid = /^\d{8}$/.test(pin);
  const canSubmit = idValid && pinValid && !submitting;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await unlock({ data: { dashboardId: idTrimmed, pin } });
      await router.navigate({ to: "/dashboard" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "EXPIRED") {
        await router.navigate({ to: "/expired" });
        return;
      }
      setError(msg || "Unable to unlock dashboard. Please verify your Dashboard ID and PIN.");
      setSubmitting(false);
    }
  }

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-lg px-4 py-12 sm:py-16 lg:py-20">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Unlock Existing Dashboard
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
            Return to your active temporary dashboard using your Dashboard ID and your 8-digit PIN. No account required.
          </p>
        </div>

        <Card className="lg-glass border-border/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Sign back in
            </CardTitle>
            <CardDescription>Both your Dashboard ID and PIN are required.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-6" noValidate>
              <div className="space-y-2">
                <Label htmlFor="dashboard-id">Dashboard ID or 6-character chat code</Label>
                <Input
                  id="dashboard-id"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="text"
                  placeholder="e.g. X7kQw8LmN2vPz4Ta"
                  value={dashboardId}
                  onChange={(e) => setDashboardId(e.target.value.replace(/^.*\/c\//, "").replace(/[\s/]/g, ""))}
                  className="font-mono"
                  aria-invalid={idInvalidShown}
                />
                {idInvalidShown && (
                  <p className="text-xs text-destructive">Invalid Dashboard ID format.</p>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pin">8-digit PIN</Label>
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    aria-pressed={showPin}
                  >
                    {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {showPin ? "Hide" : "Show"}
                  </button>
                </div>
                <InputOTP
                  id="pin"
                  maxLength={8}
                  value={pin}
                  onChange={(v) => setPin(v.replace(/\D/g, "").slice(0, 8))}
                  inputMode="numeric"
                  pattern="[0-9]*"
                >
                  <InputOTPGroup className="w-full justify-between gap-1.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                      <div key={i} className="relative flex-1">
                        <InputOTPSlot index={i} className="h-12 w-full text-lg" />
                        {!showPin && i < pin.length && (
                          <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg text-foreground">
                            •
                          </span>
                        )}
                      </div>
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>

              <div className="flex gap-3 rounded-xl border border-border/50 bg-card/30 p-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="text-xs leading-relaxed text-muted-foreground">
                  Access requires both your Dashboard ID and PIN. Your PIN is never stored in plaintext.
                  Expired dashboards cannot be recovered.
                </div>
              </div>

              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={!canSubmit}>
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Unlocking…
                  </>
                ) : (
                  "Unlock Dashboard"
                )}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                Don't have one?{" "}
                <Link to="/create" className="font-medium text-primary hover:underline">
                  Create a Dashboard
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
