import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader2, MessageSquare } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
    <main className="fixed inset-0 z-50 flex h-dvh w-screen items-center justify-center overflow-hidden bg-background px-4 text-foreground">
      <section className="flex w-full max-w-md flex-col items-center text-center">
        <div className="mb-5 ds-tile tint-indigo h-12 w-12">
          <MessageSquare className="h-5 w-5 text-white" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Start anonymous chat</h1>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Open a private conversation with the host. No account or installation required.
        </p>

        {error && (
          <Alert variant="destructive" className="mt-6 text-left">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button
          size="lg"
          className="mt-8 h-12 w-full text-base"
          onClick={handleStart}
          disabled={loading}
          aria-live="polite"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? loadingMsg : "Start Chat"}
        </Button>

        <Link to="/join" className="mt-5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          Use another code
        </Link>
      </section>
    </main>
  );
}
