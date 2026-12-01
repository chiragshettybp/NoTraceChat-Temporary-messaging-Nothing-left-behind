import { useVisitorTheme } from "@/lib/visitor-theme";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDashboardPublicMeta, startVisitorChat } from "@/lib/dashboards.functions";


const VISITOR_CHATS_KEY = "ntc_visitor_chats";
const SAFE_CODE = /^[1-9A-HJ-NP-Za-km-zABCDEFGHJKLMNPQRSTUVWXYZ23456789]{1,64}$/;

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
  const fetchMeta = useServerFn(getDashboardPublicMeta);

  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState(LOADING_MESSAGES[0]);
  const [error, setError] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [lightTheme, setLightTheme] = useState(false);
  useVisitorTheme(lightTheme);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const code = dashboardId.trim();
        if (!SAFE_CODE.test(code)) return;
        const res = await fetchMeta({ data: { codeOrId: code } });
        if (!cancelled) { setCompanyName(res.companyName); setLightTheme(res.lightTheme); }
      } catch {
        /* non-fatal — fall back to default copy */
      }
    })();
    return () => { cancelled = true; };
  }, [dashboardId, fetchMeta]);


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

      const { dashboardId: realDashboardId, chatId } = await startVisitorChat({
        data: { codeOrId: code },
      });

      saveVisitorChat(realDashboardId, chatId);

      await navigate({ to: "/c/$dashboardId/$chatId", params: { dashboardId: realDashboardId, chatId } });
    } catch (e) {
      console.error("startVisitorChat failed", e);
      if ((e as Error)?.message === "EXPIRED") {
        navigate({ to: "/expired" });
        return;
      }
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
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {companyName ? `Start Chatting with ${companyName}` : "Start Chatting"}
        </h1>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Contact us for any orders, messages, or help.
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
