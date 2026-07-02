import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Copy } from "lucide-react";
import { useState } from "react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/dashboard/$dashboardId")({
  head: ({ params }) => ({
    meta: [
      { title: "Your Dashboard — NoTraceChat" },
      { name: "description", content: `Temporary dashboard ${params.dashboardId}.` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { dashboardId } = Route.useParams();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(dashboardId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  }

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-2xl px-4 py-16">
        <Card className="lg-glass border-border/60">
          <CardHeader>
            <div className="mb-2 inline-flex items-center gap-2 text-primary">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-xs font-medium uppercase tracking-wide">Dashboard created</span>
            </div>
            <CardTitle>Save your Dashboard ID</CardTitle>
            <CardDescription>
              You'll need this ID and your PIN to sign back in. We can't recover it if lost.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="rounded-xl border border-border/60 bg-card/40 p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Dashboard ID</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 break-all font-mono text-lg text-foreground">{dashboardId}</code>
                <Button size="sm" variant="outline" onClick={copy}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>

            <p className="text-sm text-muted-foreground">
              The full dashboard experience (chat inbox, sharing, realtime) is being built next.
            </p>

            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to="/">Home</Link>
              </Button>
              <Button asChild>
                <Link to="/unlock">Sign in to a dashboard</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
