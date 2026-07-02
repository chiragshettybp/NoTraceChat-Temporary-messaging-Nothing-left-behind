import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { adminMe, adminLogout } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/onlyadmin")({
  ssr: false,
  head: () => ({
    meta: [{ name: "robots", content: "noindex, nofollow" }],
  }),
  component: AdminLayout,
});

const NAV: Array<{ to: string; label: string }> = [
  { to: "/onlyadmin", label: "Overview" },
  { to: "/onlyadmin/dashboards", label: "Dashboards" },
  { to: "/onlyadmin/conversations", label: "Conversations" },
  { to: "/onlyadmin/messages", label: "Messages" },
  { to: "/onlyadmin/files", label: "Files" },
  { to: "/onlyadmin/storage", label: "Storage" },
  { to: "/onlyadmin/ip-management", label: "IP Management" },
  { to: "/onlyadmin/rate-limits", label: "Rate Limits" },
  { to: "/onlyadmin/security", label: "Security" },
  { to: "/onlyadmin/realtime", label: "Realtime" },
  { to: "/onlyadmin/analytics", label: "Analytics" },
  { to: "/onlyadmin/activity", label: "Activity" },
  { to: "/onlyadmin/cleanup", label: "Cleanup" },
  { to: "/onlyadmin/system", label: "System" },
  { to: "/onlyadmin/logs", label: "Logs" },
  { to: "/onlyadmin/settings", label: "Settings" },
  { to: "/onlyadmin/profile", label: "Profile" },
];

function AdminLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isLogin = pathname === "/onlyadmin/login";

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["admin", "me"],
    queryFn: () => adminMe(),
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (isLogin) return;
    if (!isLoading && data && !data.authenticated) {
      navigate({ to: "/onlyadmin/login", replace: true });
    }
  }, [data, isLoading, isLogin, navigate]);

  if (isLogin) {
    // Login page renders standalone (no sidebar).
    return (
      <div className="min-h-dvh bg-background text-foreground">
        <Outlet />
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-muted-foreground">
        Loading admin console…
      </div>
    );
  }

  if (!data.authenticated) {
    return null;
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="flex min-h-dvh">
        <aside className="hidden w-60 shrink-0 border-r border-border/60 bg-card/30 md:block">
          <div className="flex h-14 items-center gap-2 border-b border-border/60 px-4">
            <span className="text-sm font-semibold tracking-tight">NoTraceChat</span>
            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
              admin
            </span>
          </div>
          <nav className="flex flex-col gap-0.5 p-2">
            {NAV.map((item) => {
              const active =
                item.to === "/onlyadmin"
                  ? pathname === "/onlyadmin"
                  : pathname === item.to || pathname.startsWith(item.to + "/");
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                    active && "bg-accent text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border/60 bg-background/70 px-4 backdrop-blur-2xl backdrop-saturate-150">
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{data.email}</span>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                {data.role}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await adminLogout();
                await refetch();
                navigate({ to: "/onlyadmin/login", replace: true });
              }}
            >
              Sign out
            </Button>
          </header>
          <main className="flex-1 overflow-x-auto p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
