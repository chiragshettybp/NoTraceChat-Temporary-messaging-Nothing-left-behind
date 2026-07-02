import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/expired")({
  head: () => ({
    meta: [
      { title: "Dashboard Expired — NoTraceChat" },
      { name: "description", content: "This temporary dashboard has expired and its data has been removed." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ExpiredPage,
});

function ExpiredPage() {
  return (
    <PageShell>
      <section className="mx-auto w-full max-w-lg px-4 py-20 text-center">
        <Card className="lg-glass border-border/60">
          <CardHeader>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted/40">
              <Clock className="h-5 w-5 text-muted-foreground" />
            </div>
            <CardTitle>Dashboard expired</CardTitle>
            <CardDescription>
              This dashboard has reached the end of its lifetime. All associated chats and data have been removed from active storage.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/">Home</Link>
            </Button>
            <Button asChild>
              <Link to="/create">Create new dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
