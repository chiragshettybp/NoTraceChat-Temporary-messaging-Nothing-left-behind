import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ShieldCheck, Clock, EyeOff, Trash2, KeyRound, Eye, Loader2, AlertCircle } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { createDashboard } from "@/lib/dashboards.functions";

const HOST_DASHBOARD_KEY = "ntc_host_dashboard_id";

const DURATIONS: { label: string; seconds: number }[] = [
  { label: "5 min", seconds: 5 * 60 },
  { label: "10 min", seconds: 10 * 60 },
  { label: "30 min", seconds: 30 * 60 },
  { label: "1 hour", seconds: 60 * 60 },
  { label: "3 hours", seconds: 3 * 60 * 60 },
  { label: "5 hours", seconds: 5 * 60 * 60 },
  { label: "9 hours", seconds: 9 * 60 * 60 },
  { label: "24 hours", seconds: 24 * 60 * 60 },
];

const PRIVACY_POINTS = [
  { icon: ShieldCheck, title: "No account required", body: "Nothing to sign up for. No email, no phone." },
  { icon: Clock, title: "Automatic expiration", body: "Your dashboard ends when its timer runs out." },
  { icon: EyeOff, title: "Anonymous conversations", body: "Visitors chat with you without revealing identity." },
  { icon: Trash2, title: "Data removed after expiration", body: "Chats and metadata are purged from active storage." },
];

export const Route = createFileRoute("/create")({
  head: () => ({
    meta: [
      { title: "Create Dashboard — NoTraceChat" },
      { name: "description", content: "Create a temporary PIN-protected messaging dashboard. No account. Automatic expiration." },
    ],
  }),
  component: CreateDashboardPage,
});

function CreateDashboardPage() {
  const router = useRouter();

  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [visitorTheme, setVisitorTheme] = useState<"dark" | "light">("dark");
  const [duration, setDuration] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pinValid = /^\d{8}$/.test(pin);
  const pinsMatch = confirmPin.length === 8 && pin === confirmPin;
  const canSubmit = pinValid && pinsMatch && duration != null && !submitting;

  const pinMismatchShown = confirmPin.length === 8 && !pinsMatch;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || duration == null) return;
    setError(null);
    setSubmitting(true);
    try {
      const { dashboardId } = await createDashboard({
        data: { pin, durationSeconds: duration, companyName: companyName.trim() || null, visitorTheme },
      });

      window.localStorage.setItem(HOST_DASHBOARD_KEY, dashboardId);

      await router.navigate({ to: "/dashboard" });
    } catch (err) {
      console.error("createDashboard failed", err);
      const message =
        err instanceof Error && err.message ? err.message : "Unknown error";
      setError(`Could not create your dashboard: ${message}`);
      setSubmitting(false);
    }

  }

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:py-16 lg:py-20">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Create Temporary Dashboard
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
            This dashboard receives anonymous conversations through a shareable chat link.
            No account is required. Everything expires automatically.
          </p>
        </div>

        <Card className="lg-glass border-border/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Set your 8-digit PIN
            </CardTitle>
            <CardDescription>
              The PIN protects your dashboard. It is hashed before storage — we never see it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-8">
              {/* Company name */}
              <div className="space-y-2">
                <Label htmlFor="company">Company name <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  id="company"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value.slice(0, 80))}
                  placeholder="e.g. Acme Inc."
                  maxLength={80}
                  autoComplete="organization"
                />
                <p className="text-xs text-muted-foreground">Shown to visitors instead of "host". You can change this later.</p>
              </div>

              {/* Visitor theme */}
              <div className="space-y-2">
                <Label id="theme-label">Visitor chat theme</Label>
                <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-2 gap-2">
                  {(["dark", "light"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={visitorTheme === t}
                      onClick={() => setVisitorTheme(t)}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-sm capitalize transition-colors ${visitorTheme === t ? "border-primary bg-secondary text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">How your chat page looks to visitors. You can change this later.</p>
              </div>

              {/* PIN */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pin">Choose PIN</Label>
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
                <PinField id="pin" value={pin} onChange={setPin} masked={!showPin} />

                <div className="space-y-2">
                  <Label htmlFor="confirm-pin">Confirm PIN</Label>
                  <PinField id="confirm-pin" value={confirmPin} onChange={setConfirmPin} masked={!showPin} />
                  {pinMismatchShown && (
                    <p className="text-xs text-destructive">PINs do not match.</p>
                  )}
                </div>
              </div>

              {/* Duration */}
              <div className="space-y-3">
                <Label>Session duration</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DURATIONS.map((d) => {
                    const active = duration === d.seconds;
                    return (
                      <button
                        key={d.seconds}
                        type="button"
                        onClick={() => setDuration(d.seconds)}
                        aria-pressed={active}
                        className={cn(
                          "rounded-xl border px-3 py-3 text-sm font-medium transition-all",
                          "border-border/60 bg-card/40 text-foreground hover:bg-card/60",
                          active && "border-primary/60 bg-primary/10 text-primary shadow-[0_0_0_1px_hsl(var(--primary)/0.4)]",
                        )}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Privacy info */}
              <div className="grid gap-3 sm:grid-cols-2">
                {PRIVACY_POINTS.map(({ icon: Icon, title, body }) => (
                  <div key={title} className="flex gap-3 rounded-xl border border-border/50 bg-card/30 p-3">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium text-foreground">{title}</p>
                      <p className="text-xs text-muted-foreground">{body}</p>
                    </div>
                  </div>
                ))}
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
                    Creating…
                  </>
                ) : (
                  "Create Dashboard"
                )}
              </Button>

              <div className="rounded-xl border border-border/50 bg-card/20 p-4 text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">Security notice</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>Your dashboard is protected by your PIN.</li>
                  <li>Store your Dashboard ID safely — you'll need it to sign back in.</li>
                  <li>If you lose both your PIN and Dashboard ID, the dashboard cannot be reopened.</li>
                  <li>After expiration, the dashboard is no longer available.</li>
                </ul>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}

function PinField({
  id,
  value,
  onChange,
  masked,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  masked: boolean;
}) {
  return (
    <InputOTP
      id={id}
      maxLength={8}
      value={value}
      onChange={(v) => onChange(v.replace(/\D/g, "").slice(0, 8))}
      inputMode="numeric"
      pattern="[0-9]*"
    >
      <InputOTPGroup className="w-full justify-between gap-1.5">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <MaskedSlot key={i} index={i} masked={masked} hasValue={i < value.length} />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}

function MaskedSlot({ index, masked, hasValue }: { index: number; masked: boolean; hasValue: boolean }) {
  return (
    <div className="relative flex-1">
      <InputOTPSlot index={index} className="h-12 w-full text-lg" />
      {masked && hasValue && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg text-foreground"
        >
          •
        </span>
      )}
    </div>
  );
}
