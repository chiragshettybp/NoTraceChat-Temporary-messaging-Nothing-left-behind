import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-10">
      <div className="ds-surface flex flex-col items-start justify-between gap-6 rounded-3xl px-6 py-6 sm:flex-row sm:items-center">
        <Link to="/" className="flex items-center gap-2">
          <span className="ds-tile tint-indigo">
            <ShieldCheck className="h-4 w-4 text-white" />
          </span>
          <span className="ios-headline">NoTraceChat</span>
        </Link>

        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 ios-subhead text-muted-foreground">
          <Link to="/privacy" className="transition-colors hover:text-foreground">Privacy</Link>
          <Link to="/terms" className="transition-colors hover:text-foreground">Terms</Link>
          <Link to="/about" className="transition-colors hover:text-foreground">About</Link>
        </nav>

        <div className="ios-caption-1 text-muted-foreground/70">
          © {year} NoTraceChat · v0.1.0
        </div>
      </div>
    </footer>
  );
}
