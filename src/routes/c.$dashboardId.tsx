import { createFileRoute, Link } from "@tanstack/react-router";
import { MessageSquare, ShieldCheck } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/c/$dashboardId")({
  head: () => ({
    meta: [
      { title: "Start Chat — NoTraceChat" },
      { name: "description", content: "Start an anonymous, temporary conversation." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ChatEntryPage,
});

function ChatEntryPage() {
  const { dashboardId } = Route.useParams();

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-lg px-4 py-16">
        <Card className="lg-glass border-border/60">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 ds-tile tint-indigo">
              <MessageSquare className="h-4 w-4 text-white" />
            </div>
            <CardTitle>You're about to start a private chat</CardTitle>
            <CardDescription>
              Your conversation is anonymous and temporary. It will disappear when the dashboard expires.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex gap-3 rounded-xl border border-border/50 bg-card/30 p-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="text-xs leading-relaxed text-muted-foreground">
                No account, no email, no phone. Each visitor gets a separate private conversation.
              </div>
            </div>
            <Button size="lg" className="w-full" disabled>
              Start Chat
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Chat creation is coming next. Dashboard: <code className="font-mono">{dashboardId.slice(0, 6)}…</code>
            </p>
            <p className="text-center text-sm text-muted-foreground">
              Wrong code?{" "}
              <Link to="/join" className="font-medium text-primary hover:underline">
                Try another
              </Link>
            </p>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
