import { createFileRoute } from "@tanstack/react-router";
import { MessageSquare } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/c/$dashboardId/$chatId")({
  head: () => ({
    meta: [
      { title: "Chat — NoTraceChat" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: VisitorChatPage,
});

function VisitorChatPage() {
  const { chatId } = Route.useParams();
  return (
    <PageShell>
      <section className="mx-auto w-full max-w-lg px-4 py-16">
        <Card className="lg-glass border-border/60">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 ds-tile tint-indigo">
              <MessageSquare className="h-4 w-4 text-white" />
            </div>
            <CardTitle>You're connected</CardTitle>
            <CardDescription>
              Your anonymous conversation has been created. The host has been notified.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-center text-sm text-muted-foreground">
            <p>The visitor chat interface arrives in the next phase.</p>
            <p className="font-mono text-xs">Chat: {chatId.slice(0, 8)}…</p>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
