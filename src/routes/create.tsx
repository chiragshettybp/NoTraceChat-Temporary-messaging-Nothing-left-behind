import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ShieldCheck, Clock, EyeOff, Trash2, KeyRound, Eye, Loader2, AlertCircle } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const CHAT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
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

function randomFromAlphabet(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function newDashboardId(): string {
  return randomFromAlphabet(BASE58, 22);
}

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

async function hashPin(pin: string, saltB64: string): Promise<string> {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toB64(bits);
}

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
      const saltBytes = new Uint8Array(16);
      crypto.getRandomValues(saltBytes);
      const saltB64 = toB64(saltBytes);
      const pinHash = await hashPin(pin, saltB64);
      const expiresAt = new Date(Date.now() + duration * 1000).toISOString();

      let createdId = "";
      for (let attempt = 0; attempt < 8; attempt++) {
        const dashboardId = newDashboardId();
        const publicChatCode = randomFromAlphabet(CHAT_CODE_ALPHABET, 6);
        const { error } = await supabase.from("dashboards").insert({
          dashboard_id: dashboardId,
          pin_hash: pinHash,
          pin_salt: saltB64,
          pin_algo: "pbkdf2-sha256-600000",
          public_chat_code: publicChatCode,
          duration_seconds: duration,
          expires_at: expiresAt,
        });

        if (!error) {
          createdId = dashboardId;
          break;
        }

        if (error.code !== "23505" || attempt === 7) {
          console.error("dashboard insert failed", error);
          throw error;
        }
      }

      window.localStorage.setItem(HOST_DASHBOARD_KEY, createdId);

      await router.navigate({ to: "/dashboard" });
    } catch (err) {
      console.error(err);
      setError("Could not create your dashboard. Please try again.");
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
