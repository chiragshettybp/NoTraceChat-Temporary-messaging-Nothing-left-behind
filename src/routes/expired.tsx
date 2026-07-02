import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { useEffect, useState } from "react";
import { z } from "zod";
import { Clock, ShieldCheck, Link2Off, Users, Ban, Trash2, Plus, Home, Loader2 } from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { verifyExpiredDashboard } from "@/lib/dashboards.functions";

const searchSchema = z.object({
  id: z.string().min(1).max(64).optional(),
});

export const Route = createFileRoute("/expired")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Dashboard Expired — NoTraceChat" },
      {
        name: "description",
        content:
          "This temporary dashboard is no longer active. Create a new NoTraceChat dashboard to start a fresh private conversation.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ExpiredPage,
});

const POINTS = [
  { icon: Trash2, text: "Temporary dashboard completed." },
  { icon: Ban, text: "Temporary conversations are no longer available." },
  { icon: Link2Off, text: "Shared links are no longer valid." },
  { icon: Users, text: "Visitors can no longer connect." },
  { icon: ShieldCheck, text: "The dashboard cannot be reopened." },
];

function clearBrowserState(dashboardId?: string) {
  // Tear down all realtime channels for this tab.
  try {
    supabase.removeAllChannels();
  } catch {}
  if (typeof window === "undefined") return;
  const scrub = (storage: Storage) => {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (!key) continue;
      if (
        key.startsWith("ntc:") ||
        (dashboardId && key.includes(dashboardId))
      ) {
        storage.removeItem(key);
      }
    }
  };
  try {
    scrub(window.sessionStorage);
  } catch {}
  try {
    scrub(window.localStorage);
  } catch {}
}

function ExpiredPage() {
  const { id } = Route.useSearch();
  const navigate = useNavigate();
  const verify = useServerFn(verifyExpiredDashboard);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    clearBrowserState(id);
    verify({ data: { dashboardId: id } })
      .then((res) => {
        if (cancelled) return;
        if (res.status === "active") {
          // Not actually expired — send the visitor back to the entry point.
          if (id) navigate({ to: "/c/$dashboardId", params: { dashboardId: id }, replace: true });
        }
      })
      .catch(() => {
        // Swallow — expired page is the terminal, generic experience.
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, navigate, verify]);

  return (
    <PageShell>
      <section
        className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24"
        aria-labelledby="expired-title"
      >
        <div
          className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-muted/30 ring-1 ring-border/60"
          aria-hidden="true"
        >
          <Clock className="h-9 w-9 text-muted-foreground" />
        </div>

        <h1 id="expired-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Dashboard expired
        </h1>
        <p className="mt-3 max-w-md text-balance text-muted-foreground">
          This temporary dashboard is no longer active. Its session has ended and it can no longer be accessed.
        </p>

        <Card className="lg-glass mt-8 w-full border-border/60 text-left">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">What this means</CardTitle>
            <CardDescription>
              A short summary of the current state of this dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {POINTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm">
                  <span
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted/40 ring-1 ring-border/60"
                    aria-hidden="true"
                  >
                    <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  </span>
                  <span className="text-foreground/90">{text}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <div className="mt-8 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <Button asChild size="lg" className="sm:min-w-[220px]">
            <Link to="/create">
              <Plus className="mr-2 h-4 w-4" />
              Create new dashboard
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="sm:min-w-[160px]">
            <Link to="/">
              <Home className="mr-2 h-4 w-4" />
              Return home
            </Link>
          </Button>
        </div>

        <p
          className="mt-8 flex items-center justify-center gap-2 text-xs text-muted-foreground"
          aria-live="polite"
        >
          {checking ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Confirming dashboard state…
            </>
          ) : (
            <>
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              No account. No history. Every new dashboard starts fresh.
            </>
          )}
        </p>
      </section>
    </PageShell>
  );
}
