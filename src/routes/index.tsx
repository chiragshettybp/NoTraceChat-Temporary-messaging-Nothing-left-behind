import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/landing/PageShell";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Features } from "@/components/landing/Features";
import { PrivacySection } from "@/components/landing/PrivacySection";
import { FAQ } from "@/components/landing/FAQ";
import { FinalCTA } from "@/components/landing/FinalCTA";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NoTraceChat — Temporary, anonymous messaging" },
      {
        name: "description",
        content:
          "Create a temporary PIN-protected dashboard, share a chat link, and receive anonymous conversations. Everything is removed when the session ends.",
      },
      { property: "og:title", content: "NoTraceChat — Temporary, anonymous messaging" },
      {
        property: "og:description",
        content:
          "Temporary messaging without accounts. Share a link, chat anonymously, and let the session disappear.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <PageShell>
      <Hero />
      <HowItWorks />
      <Features />
      <PrivacySection />
      <FAQ />
      <FinalCTA />
    </PageShell>
  );
}
