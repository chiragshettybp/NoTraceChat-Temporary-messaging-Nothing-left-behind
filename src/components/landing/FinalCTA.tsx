import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function FinalCTA() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
      <div className="lg-material relative overflow-hidden p-10 text-center sm:p-16">
        <h2 className="ios-large-title mx-auto max-w-2xl text-balance text-3xl sm:text-4xl md:text-5xl">
          Start a temporary dashboard in seconds.
        </h2>
        <p className="ios-body mx-auto mt-4 max-w-xl text-balance text-muted-foreground">
          No signup. No profile. Just a PIN, a link, and conversations that end when you say so.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-2 sm:flex-row">
          <Button asChild size="lg" className="ds-control w-full sm:w-auto sm:px-6">
            <Link to="/create">
              Create Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary" className="ds-control w-full sm:w-auto sm:px-6">
            <Link to="/unlock">Unlock Dashboard</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
