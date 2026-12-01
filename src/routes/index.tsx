import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/landing/PageShell";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Features } from "@/components/landing/Features";
import { PrivacySection } from "@/components/landing/PrivacySection";
import { FAQ } from "@/components/landing/FAQ";
import { FinalCTA } from "@/components/landing/FinalCTA";
import { BlankPage } from "@/components/landing/BlankPage";

const SITE_URL = "https://notracechat.lovable.app";
const TITLE = "NoTraceChat — Temporary, anonymous messaging";
const DESC =
  "Create a temporary PIN-protected dashboard, share a chat link, and receive anonymous conversations. Everything is removed when the session ends.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:url", content: SITE_URL },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: SITE_URL }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "NoTraceChat",
          applicationCategory: "CommunicationApplication",
          operatingSystem: "Web",
          description: DESC,
          url: SITE_URL,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        }),
      },
    ],
  }),
  // TEMPORARY: the landing page is swapped for a blank page.
  // To restore, change `component: BlankHome` back to `component: LandingPage`.
  component: BlankHome,
});

function BlankHome() {
  return <BlankPage />;
}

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
