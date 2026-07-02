import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Eye,
  Fingerprint,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import { useState } from "react";

import { PageShell } from "@/components/landing/PageShell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { broadcastOnce } from "@/lib/realtime-broadcast";

const VISITOR_CHATS_KEY = "ntc_visitor_chats";
const SAFE_CODE = /^[1-9A-HJ-NP-Za-km-z]{1,64}$/;

export const Route = createFileRoute("/c/$dashboardId")({
  head: () => ({
    meta: [
      { title: "Start Anonymous Chat — NoTraceChat" },
      {
        name: "description",
        content: "Start a private, anonymous, temporary conversation. No account required.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: VisitorRouteShell,
});

const PRIVACY_POINTS = [
  { icon: Fingerprint, label: "No account required" },
  { icon: Eye, label: "Anonymous conversation" },
  { icon: Timer, label: "Temporary messages" },
  { icon: Sparkles, label: "Automatic deletion" },
  { icon: Zap, label: "Realtime messaging" },
  { icon: Lock, label: "Minimal data retention" },
];

const STEPS = [
  { n: 1, label: "Start Chat" },
  { n: 2, label: "A private temporary conversation is created" },
  { n: 3, label: "The host receives your message instantly" },
  { n: 4, label: "Chat data is removed per the deletion policy" },
];

const LOADING_MESSAGES = [
  "Creating secure conversation...",
  "Preparing temporary session...",
  "Connecting to host...",
];

function VisitorRouteShell() {
  const isChatRoute = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId === "/c/$dashboardId/$chatId"),
  });

  return isChatRoute ? <Outlet /> : <VisitorEntryPage />;
}

function VisitorEntryPage() {
  const { dashboardId } = Route.useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState(LOADING_MESSAGES[0]);
  const [error, setError] = useState<string | null>(null);

  function saveVisitorChat(realDashboardId: string, chatId: string) {
    try {
      const raw = localStorage.getItem(VISITOR_CHATS_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[realDashboardId] = chatId;
      localStorage.setItem(VISITOR_CHATS_KEY, JSON.stringify(map));
    } catch {
      /* localStorage unavailable — chat page still works via URL */
    }
  }

  async function handleStart() {
    if (loading) return;
    setError(null);
    setLoading(true);
    setLoadingMsg(LOADING_MESSAGES[0]);
    const rotator = setInterval(() => {
      setLoadingMsg((m) => {
        const i = LOADING_MESSAGES.indexOf(m);
        return LOADING_MESSAGES[(i + 1) % LOADING_MESSAGES.length];
      });
    }, 900);
    try {
      const code = dashboardId.trim();
      if (!SAFE_CODE.test(code)) {
        navigate({ to: "/expired" });
        return;
      }

      // 1. Validate dashboard is active + not expired.
      // The param may be either the internal dashboard_id or the 6-char public_chat_code.
      const { data: dashboard, error: dErr } = await supabase
        .from("dashboards")
        .select("dashboard_id, expires_at, status, chat_count, public_chat_code")
        .or(`dashboard_id.eq.${code},public_chat_code.eq.${code.toUpperCase()}`)
        .maybeSingle();
      if (dErr) throw dErr;
      if (!dashboard) {
        navigate({ to: "/expired" });
        return;
      }
      if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= new Date()) {
        navigate({ to: "/expired" });
        return;
      }
      const realDashboardId = dashboard.dashboard_id;

      // 2. Create a conversation. Keep this direct and simple: if a number collides,
      // try the next number and never leave the visitor stuck on the loading state.
      const { data: existing } = await supabase
        .from("conversations")
        .select("anon_number")
        .eq("dashboard_id", realDashboardId)
        .order("anon_number", { ascending: false })
        .limit(1);

      const nextBase = (existing?.[0]?.anon_number ?? 0) + 1;
      let chatId = "";
      let anonNumber = nextBase;
      for (let attempt = 0; attempt < 10; attempt++) {
        anonNumber = nextBase + attempt;
        const { data: created, error: iErr } = await supabase
          .from("conversations")
          .insert({
            dashboard_id: realDashboardId,
            anon_number: anonNumber,
            status: "active",
            unread_host: 0,
          })
          .select("id")
          .single();
        if (!iErr && created) {
          chatId = created.id;
          break;
        }
        if (iErr?.code !== "23505") throw iErr;
      }
      if (!chatId) throw new Error("Could not create conversation");

      // 3. Bump dashboard activity (best effort)
      const now = new Date().toISOString();
      await supabase
        .from("dashboards")
        .update({
          chat_count: (dashboard.chat_count ?? 0) + 1,
          last_activity: now,
        })
        .eq("dashboard_id", realDashboardId);

      await broadcastOnce(supabase, `dash:${realDashboardId}`, "convo-new", {
        id: chatId,
        anon_number: anonNumber,
        status: "active",
        unread_host: 0,
        last_activity: now,
        created_at: now,
      });

      saveVisitorChat(realDashboardId, chatId);

      await navigate({ to: "/c/$dashboardId/$chatId", params: { dashboardId: realDashboardId, chatId } });
    } catch (e) {
      console.error("startVisitorChat failed", e);
      setError("We couldn't start your chat. Please check your connection and try again.");
      setLoading(false);
    } finally {
      clearInterval(rotator);
    }
  }

  return (
    <PageShell>
      <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:py-16">
        <Card className="lg-glass border-border/60">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 ds-tile tint-indigo">
              <MessageSquare className="h-4 w-4 text-white" />
            </div>
            <CardTitle className="text-2xl sm:text-3xl">Anonymous Temporary Chat</CardTitle>
            <CardDescription className="text-base">
              You're about to start a temporary private conversation. No account. No signup. No installation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Privacy</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PRIVACY_POINTS.map(({ icon: Icon, label }) => (
                  <div
                    key={label}
                    className="flex items-center gap-3 rounded-xl border border-border/50 bg-card/30 p-3"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-primary" />
                    <span className="text-sm">{label}</span>
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            <div>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">How this works</h2>
              <ol className="space-y-3">
                {STEPS.map(({ n, label }) => (
                  <li key={n} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/40 text-xs font-medium">
                      {n}
                    </span>
                    <span className="text-sm leading-6 text-foreground/90">{label}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex gap-3 rounded-xl border border-border/50 bg-card/30 p-4">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="text-xs leading-relaxed text-muted-foreground">
                Every visitor receives a completely separate conversation. Other visitors cannot read your
                messages. The host can manage multiple conversations independently.
              </div>
            </div>

            <Button
              size="lg"
              className="h-12 w-full text-base"
              onClick={handleStart}
              disabled={loading}
              aria-live="polite"
            >
              {loading ? loadingMsg : "Start Anonymous Chat"}
            </Button>

            <div className="flex items-start gap-2 text-center text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="text-left">
                Your session is temporary. When the host ends the dashboard or it expires, active chat data
                is removed.
              </span>
            </div>

            <p className="text-center text-sm text-muted-foreground">
              Wrong link?{" "}
              <Link to="/join" className="font-medium text-primary hover:underline">
                Try another code
              </Link>
            </p>
          </CardContent>
        </Card>
      </section>
    </PageShell>
  );
}
