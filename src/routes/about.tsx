import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ShieldCheck,
  Clock,
  UserX,
  Zap,
  EyeOff,
  KeyRound,
  Lock,
  Radio,
  Smartphone,
  Mic,
  Video,
  Users,
  QrCode,
  ArrowRight,
} from "lucide-react";

import { PageShell } from "@/components/landing/PageShell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const TITLE = "About — NoTraceChat";
const DESC =
  "NoTraceChat is a privacy-first temporary messaging platform. No accounts, no history — just short-lived conversations that end when you say they end.";

const principles = [
  { icon: UserX, title: "No accounts", body: "Nothing to sign up for. Nothing to log in to. Nothing to delete later." },
  { icon: Clock, title: "Temporary dashboards", body: "Every dashboard has a fixed lifetime you choose when you create it." },
  { icon: EyeOff, title: "Anonymous conversations", body: "Visitors join as an anonymous number. No name, email, or profile required." },
  { icon: Radio, title: "Realtime messaging", body: "Messages arrive instantly for both host and visitor while the dashboard is active." },
  { icon: Zap, title: "Automatic expiration", body: "When the timer ends, the dashboard and its conversations are removed from active storage." },
  { icon: ShieldCheck, title: "Minimal data collection", body: "Only what's needed to run a temporary session — nothing more." },
  { icon: KeyRound, title: "PIN-protected access", body: "Only the host can reopen a dashboard, using a PIN they set at creation." },
  { icon: Lock, title: "Privacy by design", body: "Defaults are the safe defaults. There's no tracking pixel to turn off." },
];

const tech = [
  "TanStack Start (React)",
  "Supabase Postgres + Realtime",
  "Row Level Security",
  "PBKDF2 PIN hashing",
  "Server-side session cookies",
  "Modern Web Platform APIs",
];

const future = [
  { icon: Lock, title: "End-to-end encryption mode" },
  { icon: Smartphone, title: "Progressive Web App" },
  { icon: Mic, title: "Voice messages" },
  { icon: Video, title: "Video messages" },
  { icon: Users, title: "Group sessions" },
  { icon: QrCode, title: "QR sharing improvements" },
];

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/about" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: "/about" }],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-14 sm:py-20">
        {/* Hero */}
        <section className="text-center">
          <p className="ios-caption uppercase tracking-widest text-muted-foreground">About</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">
            Temporary conversations, on your terms.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-muted-foreground">
            NoTraceChat is a privacy-first temporary messaging platform. No accounts, no permanent
            history — just short-lived dashboards that end when you say they end.
          </p>
        </section>

        {/* Mission */}
        <section className="mt-14 grid gap-4 sm:grid-cols-2">
          <Card className="lg-glass border-border/60">
            <CardHeader>
              <CardTitle>Our mission</CardTitle>
              <CardDescription>Why NoTraceChat exists.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-foreground/85">
              Most messaging tools assume you want a permanent record — an account, a history, a
              profile that follows you across sessions. NoTraceChat starts from the opposite
              assumption: enable a real conversation, then get out of the way when it's over.
            </CardContent>
          </Card>
          <Card className="lg-glass border-border/60">
            <CardHeader>
              <CardTitle>What makes it different</CardTitle>
              <CardDescription>Ephemeral by design, not as a bolt-on.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-foreground/85">
              There is no "delete my account" flow, because there is no account. Every dashboard
              carries an expiration from the moment it's created, and both the host and every
              visitor see the same lifetime.
            </CardContent>
          </Card>
        </section>

        {/* Core principles */}
        <section className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">Core principles</h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {principles.map(({ icon: Icon, title, body }) => (
              <Card key={title} className="lg-glass border-border/60">
                <CardHeader className="pb-2">
                  <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-muted/40 ring-1 ring-border/60">
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </span>
                  <CardTitle className="text-base">{title}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-foreground/80">{body}</CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Technology */}
        <section className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">Technology</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            NoTraceChat is built on modern web infrastructure chosen to match its ephemeral,
            privacy-first goals.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {tech.map((t) => (
              <li
                key={t}
                className="lg-glass rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80"
              >
                {t}
              </li>
            ))}
          </ul>
        </section>

        {/* Future */}
        <section className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">Future vision</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            The roadmap below reflects directions we're exploring. Timelines are intentionally
            omitted — we ship features when they're genuinely ready.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {future.map(({ icon: Icon, title }) => (
              <div
                key={title}
                className="lg-glass flex items-center gap-3 rounded-2xl border border-border/60 p-4"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted/40 ring-1 ring-border/60">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </span>
                <span className="text-sm">{title}</span>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mt-16 rounded-3xl border border-border/60 bg-muted/10 p-8 text-center sm:p-12">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Ready to try a temporary dashboard?
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            Create a dashboard, share the link, and let it disappear when you're done.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="sm:min-w-[200px]">
              <Link to="/create">
                Create Dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="sm:min-w-[180px]">
              <Link to="/unlock">Unlock Dashboard</Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="sm:min-w-[140px]">
              <Link to="/">Return Home</Link>
            </Button>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
