import { Link } from "@tanstack/react-router";
import { ArrowRight, KeyRound, Link2, MessagesSquare, Sparkles, Timer, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const trust = [
  { icon: UserX, label: "No Accounts" },
  { icon: Timer, label: "Temporary Sessions" },
  { icon: Sparkles, label: "Automatic Deletion" },
  { icon: MessagesSquare, label: "Anonymous Conversations" },
  { icon: Link2, label: "Shareable Chat Links" },
];

export function Hero() {
  return (
    <section className="relative mx-auto max-w-6xl px-4 pt-14 sm:pt-20 lg:pt-28">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <Badge variant="secondary" className="rounded-full px-3 py-1 ios-caption-1">
          <KeyRound className="mr-1.5 h-3 w-3" /> PIN-protected · Anonymous · Ephemeral
        </Badge>

        <h1 className="ios-large-title mt-5 text-balance text-4xl sm:text-5xl md:text-6xl">
          Temporary messaging.
          <br />
          <span className="text-muted-foreground">Nothing left behind.</span>
        </h1>

        <p className="ios-body mt-5 max-w-xl text-balance text-muted-foreground">
          Create a temporary dashboard, share a chat link, and receive anonymous conversations.
          When your session expires, everything is removed.
        </p>

        <div className="mt-8 flex w-full flex-col items-center gap-2 sm:w-auto sm:flex-row">
          <Button asChild size="lg" className="ds-control w-full sm:w-auto sm:px-6">
            <Link to="/create">
              Create Temporary Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary" className="ds-control w-full sm:w-auto sm:px-6">
            <Link to="/unlock">Unlock Existing Dashboard</Link>
          </Button>
        </div>

        <ul className="mt-10 flex flex-wrap items-center justify-center gap-2">
          {trust.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="lg-thin flex items-center gap-2 rounded-full px-3 py-1.5 ios-caption-1 text-muted-foreground"
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
