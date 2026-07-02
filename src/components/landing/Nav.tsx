import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Logo } from "./Logo";
import { cn } from "@/lib/utils";

const links = [
  { to: "/", label: "Home" },
  { to: "/privacy", label: "Privacy" },
  { to: "/terms", label: "Terms" },
  { to: "/about", label: "About" },
] as const;

export function Nav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 safe-top border-b border-white/10 bg-background/40 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_8px_24px_-12px_rgba(0,0,0,0.5)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.06] to-transparent" />
      <div className="relative w-full px-4 sm:px-6">
        <nav className="flex h-14 items-center justify-between">
          <Link to="/" className="flex items-center gap-2 press-scale">
            <Logo className="h-8 w-8" />
            <span className="ios-headline">NoTraceChat</span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                activeOptions={{ exact: true }}
                className="rounded-full px-3 py-1.5 ios-subhead text-muted-foreground transition-colors hover:text-foreground data-[status=active]:text-foreground"
              >
                {l.label}
              </Link>
            ))}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/unlock">Unlock</Link>
            </Button>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/create">Create Dashboard</Link>
            </Button>
          </div>

          <div className="md:hidden">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full" aria-label="Open menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[86%] max-w-sm border-l-0 bg-transparent p-0">
                <div className="lg-material m-3 flex h-[calc(100dvh-1.5rem)] flex-col p-4">
                  <SheetHeader className="flex-row items-center justify-between space-y-0">
                    <SheetTitle className="ios-title-3">Menu</SheetTitle>
                    <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setOpen(false)} aria-label="Close">
                      <X className="h-5 w-5" />
                    </Button>
                  </SheetHeader>
                  <div className="mt-6 flex flex-col gap-1">
                    {links.map((l) => (
                      <Link
                        key={l.to}
                        to={l.to}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "rounded-2xl px-4 py-3 ios-headline text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground data-[status=active]:text-foreground",
                        )}
                      >
                        {l.label}
                      </Link>
                    ))}
                  </div>
                  <div className="mt-auto flex flex-col gap-2 pt-6">
                    <Button asChild size="lg" className="ds-control w-full">
                      <Link to="/create" onClick={() => setOpen(false)}>Create Dashboard</Link>
                    </Button>
                    <Button asChild size="lg" variant="secondary" className="ds-control w-full">
                      <Link to="/unlock" onClick={() => setOpen(false)}>Unlock Dashboard</Link>
                    </Button>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </nav>
      </div>
    </header>
  );
}
