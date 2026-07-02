import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { adminMe, adminLogout } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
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

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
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
            onClick={onNavigate}
            className={cn(
              "rounded-md px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground min-h-11 flex items-center",
              active && "bg-accent text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AdminLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isLogin = pathname === "/onlyadmin/login";
  const [mobileOpen, setMobileOpen] = useState(false);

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

  const currentLabel =
    NAV.find((n) =>
      n.to === "/onlyadmin"
        ? pathname === "/onlyadmin"
        : pathname === n.to || pathname.startsWith(n.to + "/"),
    )?.label ?? "Admin";

  if (isLogin) {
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
          <NavList pathname={pathname} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border/60 bg-background/70 px-3 backdrop-blur-2xl backdrop-saturate-150 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="md:hidden h-10 w-10 shrink-0"
                    aria-label="Open navigation"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 p-0">
                  <SheetHeader className="border-b border-border/60 px-4 py-3">
                    <SheetTitle className="flex items-center gap-2 text-sm">
                      NoTraceChat
                      <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
                        admin
                      </span>
                    </SheetTitle>
                  </SheetHeader>
                  <NavList pathname={pathname} onNavigate={() => setMobileOpen(false)} />
                </SheetContent>
              </Sheet>
              <span className="truncate text-sm font-medium md:hidden">{currentLabel}</span>
              <div className="hidden min-w-0 items-center gap-3 text-sm text-muted-foreground md:flex">
                <span className="truncate font-medium text-foreground">{data.email}</span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                  {data.role}
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0"
              onClick={async () => {
                await adminLogout();
                await refetch();
                navigate({ to: "/onlyadmin/login", replace: true });
              }}
            >
              Sign out
            </Button>
          </header>
          <main className="flex-1 overflow-x-auto p-4 sm:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
