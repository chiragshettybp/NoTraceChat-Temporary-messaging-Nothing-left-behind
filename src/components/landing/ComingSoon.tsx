import { Link } from "@tanstack/react-router";
import { ArrowLeft, Construction } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "./PageShell";

export function ComingSoon({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <PageShell>
      <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-24 text-center">
        <span className="ds-tile tint-indigo mb-5">
          <Construction className="h-4 w-4 text-white" />
        </span>
        <p className="ios-eyebrow text-muted-foreground/80">{eyebrow}</p>
        <h1 className="ios-large-title mt-2 text-balance">{title}</h1>
        <p className="ios-body mt-3 text-balance text-muted-foreground">{description}</p>
        <Button asChild size="lg" variant="secondary" className="ds-control mt-8">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" /> Back to home
          </Link>
        </Button>
      </section>
    </PageShell>
  );
}
