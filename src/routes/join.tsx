import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { MessageSquare, Loader2, AlertCircle, ShieldCheck } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { joinChat } from "@/lib/dashboards.functions";

const CODE_ALPHABET = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const ALLOWED_CHARS = /[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g;

export const Route = createFileRoute("/join")({
  head: () => ({
    meta: [
      { title: "Join Anonymous Chat — NoTraceChat" },
      { name: "description", content: "Enter the chat code shared with you to start a temporary private conversation. No account required." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: JoinPage,
});

function JoinPage() {
  const router = useRouter();
  const join = useServerFn(joinChat);

  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = CODE_ALPHABET.test(code);
  const canSubmit = valid && !submitting;

  function normalize(v: string) {
    const up = v.toUpperCase();
    const matched = up.match(ALLOWED_CHARS)?.join("") ?? "";
    return matched.slice(0, 6);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await join({ data: { code } });
      await router.navigate({ to: "/c/$dashboardId", params: { dashboardId: res.dashboardId } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "EXPIRED") {
        await router.navigate({ to: "/expired" });
        return;
      }
      setError("Unable to find an active chat. Please verify the code and try again.");
      setSubmitting(false);
    }
  }

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-lg px-4 py-12 sm:py-16 lg:py-20">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Join Anonymous Chat
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
            Enter the chat code shared with you to start a temporary private conversation. No account required.
          </p>
        </div>

        <Card className="lg-glass border-border/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              Enter chat code
            </CardTitle>
            <CardDescription>Six characters, letters and numbers.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-6" noValidate>
              <div className="space-y-2">
                <Label htmlFor="code">Public Chat Code</Label>
                <InputOTP
                  id="code"
                  maxLength={6}
                  value={code}
                  onChange={(v) => setCode(normalize(v))}
                  pattern="[A-Za-z0-9]*"
                  autoFocus
                >
                  <InputOTPGroup className="w-full justify-between gap-2">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <InputOTPSlot key={i} index={i} className="h-12 flex-1 text-lg font-mono uppercase" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
                {code.length > 0 && !valid && (
                  <p className="text-xs text-muted-foreground">Keep typing — codes are 6 characters.</p>
                )}
              </div>

              <div className="flex gap-3 rounded-xl border border-border/50 bg-card/30 p-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="text-xs leading-relaxed text-muted-foreground">
                  No registration required. Each visitor receives a separate private conversation, and chats
                  automatically expire when the dashboard ends.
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
                    Joining…
                  </>
                ) : (
                  "Join Chat"
                )}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                Have a Dashboard ID and PIN?{" "}
                <Link to="/unlock" className="font-medium text-primary hover:underline">
                  Unlock a dashboard
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
