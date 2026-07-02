import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/landing/LegalPage";

const LAST_UPDATED = "July 2, 2026";
const VERSION = "1.0";
const TITLE = "Privacy Policy — NoTraceChat";
const DESC =
  "How NoTraceChat handles data for temporary, anonymous conversations. We are designed to minimize what we collect and to remove data when a session ends.";

const sections: LegalSection[] = [
  {
    id: "introduction",
    title: "Introduction",
    body: (
      <>
        <p>
          NoTraceChat is a privacy-first temporary messaging platform. There are no accounts, no
          profiles, and no permanent conversation history. This policy describes what data the
          application uses to operate, and what happens to that data when a temporary dashboard
          ends.
        </p>
      </>
    ),
  },
  {
    id: "information-collected",
    title: "Information We Collect",
    body: (
      <>
        <p>
          NoTraceChat is intentionally designed to minimize data collection. We only process the
          information needed to operate a temporary dashboard and its conversations.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>A generated dashboard identifier.</li>
          <li>A secure hash of the PIN you choose (never the PIN itself).</li>
          <li>Chosen session duration and expiration timestamp.</li>
          <li>Temporary conversation and message content while the dashboard is active.</li>
          <li>Basic technical logs required to operate the service (for example, request
            timestamps and error diagnostics).</li>
        </ul>
      </>
    ),
  },
  {
    id: "temporary-dashboard-data",
    title: "Temporary Dashboard Data",
    body: (
      <>
        <p>Every temporary dashboard is associated with:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="font-medium">Dashboard ID</span> — a randomly generated identifier.</li>
          <li><span className="font-medium">PIN</span> — stored only as a salted secure hash. The
            application never stores or has access to the plaintext PIN.</li>
          <li><span className="font-medium">Expiration time</span> — determined by the duration you
            chose when creating the dashboard.</li>
          <li><span className="font-medium">Conversation metadata</span> — such as anonymous
            visitor numbers, activity timestamps, and status.</li>
        </ul>
      </>
    ),
  },
  {
    id: "messages",
    title: "Messages",
    body: (
      <>
        <p>
          Messages exist only while the parent dashboard is active. When the dashboard expires or
          is ended by the host, associated messages are removed from the application's active
          storage as part of the deletion workflow. Standard operational backups and provider-level
          logs may retain fragments for a limited period, in line with our infrastructure provider's
          policies.
        </p>
      </>
    ),
  },
  {
    id: "files",
    title: "Files & Uploads",
    body: (
      <>
        <p>
          Any files that a future release allows you to upload are treated as temporary. They are
          removed when the associated conversation or dashboard expires or is ended, using the same
          deletion workflow as messages.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies & Local Storage",
    body: (
      <>
        <p>NoTraceChat uses only essential storage mechanisms:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>An HTTP-only session cookie used to keep a host signed in to their unlocked
            dashboard.</li>
          <li>An HTTP-only visitor cookie used to bind an anonymous visitor to a single
            conversation.</li>
          <li>Small amounts of local storage for UI state (for example, theme).</li>
        </ul>
        <p>
          No advertising cookies, analytics cookies, or cross-site trackers are used by default.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>All traffic is served over HTTPS.</li>
          <li>PINs are stored as PBKDF2 salted hashes, never in plaintext.</li>
          <li>Server-side validation is applied to every state-changing action.</li>
          <li>Row Level Security policies scope access at the database layer.</li>
          <li>Session tokens are stored in secure, HTTP-only cookies.</li>
        </ul>
        <p>
          No system can guarantee absolute security. We take reasonable technical and organizational
          measures appropriate to a temporary messaging service.
        </p>
      </>
    ),
  },
  {
    id: "third-parties",
    title: "Third-Party Services",
    body: (
      <>
        <p>NoTraceChat relies on a small number of infrastructure providers:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="font-medium">Supabase</span> — database, realtime, and authentication
            primitives.</li>
          <li><span className="font-medium">Hosting provider</span> — serves the application and
            executes server-side functions.</li>
          <li><span className="font-medium">Browser Notification APIs</span> — used only if you
            explicitly opt in to notifications.</li>
        </ul>
        <p>We do not sell or share personal data with third parties for marketing purposes.</p>
      </>
    ),
  },
  {
    id: "user-rights",
    title: "Your Controls",
    body: (
      <>
        <p>Because there are no accounts, you control dashboard lifetime directly:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>End a dashboard from the host controls at any time.</li>
          <li>Close individual conversations while the dashboard is active.</li>
          <li>Allow the dashboard to expire automatically at the end of its duration.</li>
        </ul>
      </>
    ),
  },
  {
    id: "policy-updates",
    title: "Policy Updates",
    body: (
      <>
        <p>
          We may update this policy as the service evolves. Changes will be reflected on this page
          along with a new "last updated" date and version.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <>
        <p>
          Questions about this policy can be sent to the project maintainers. You can also review
          our <Link to="/terms" className="underline underline-offset-4">Terms of Service</Link>{" "}
          or learn more <Link to="/about" className="underline underline-offset-4">about the
          project</Link>.
        </p>
      </>
    ),
  },
];

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "/privacy" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: "/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Privacy"
      title="Privacy Policy"
      intro={
        <p>
          NoTraceChat is designed to minimize what we collect. This page explains what a temporary
          dashboard actually stores, how long it stays around, and how you stay in control.
        </p>
      }
      sections={sections}
      lastUpdated={LAST_UPDATED}
      version={VERSION}
    />
  );
}
