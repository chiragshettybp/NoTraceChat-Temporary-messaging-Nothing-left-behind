import type { ReactNode } from "react";
import { PageShell } from "./PageShell";

export type LegalSection = {
  id: string;
  title: string;
  body: ReactNode;
};

export function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
  lastUpdated,
  version,
  footer,
}: {
  eyebrow: string;
  title: string;
  intro: ReactNode;
  sections: LegalSection[];
  lastUpdated: string;
  version: string;
  footer?: ReactNode;
}) {
  return (
    <PageShell>
      <article className="mx-auto w-full max-w-3xl px-4 py-14 sm:py-20">
        <header className="mb-10 text-center">
          <p className="ios-caption uppercase tracking-widest text-muted-foreground">{eyebrow}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <div className="mt-4 text-balance text-muted-foreground">{intro}</div>
        </header>

        <nav aria-label="On this page" className="lg-glass mb-10 rounded-2xl border border-border/60 p-4">
          <p className="ios-caption mb-2 uppercase tracking-wider text-muted-foreground">On this page</p>
          <ol className="grid gap-1 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {String(i + 1).padStart(2, "0")}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="space-y-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="text-xl font-semibold tracking-tight">
                <span className="mr-2 text-muted-foreground">{String(i + 1).padStart(2, "0")}.</span>
                {s.title}
              </h2>
              <div className="prose-legal mt-3 space-y-3 text-sm leading-relaxed text-foreground/85">
                {s.body}
              </div>
            </section>
          ))}
        </div>

        {footer}

        <footer className="mt-14 flex flex-col items-center gap-1 text-center text-xs text-muted-foreground">
          <p>Last updated: {lastUpdated}</p>
          <p>Version {version}</p>
        </footer>
      </article>
    </PageShell>
  );
}
