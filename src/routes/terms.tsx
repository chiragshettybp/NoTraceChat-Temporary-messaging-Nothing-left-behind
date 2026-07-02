import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/landing/LegalPage";

const LAST_UPDATED = "July 2, 2026";
const VERSION = "1.0";
const TITLE = "Terms of Service — NoTraceChat";
const DESC =
  "The terms that govern your use of NoTraceChat, a privacy-first temporary messaging platform without accounts.";

const sections: LegalSection[] = [
  {
    id: "acceptance",
    title: "Acceptance of Terms",
    body: (
      <p>
        By accessing or using NoTraceChat, you agree to these Terms of Service. If you do not
        agree, do not use the service.
      </p>
    ),
  },
  {
    id: "service",
    title: "Description of Service",
    body: (
      <p>
        NoTraceChat is a temporary, PIN-protected messaging platform. It allows hosts to create
        short-lived dashboards that anonymous visitors can join through a shared link or code. It is
        not designed as a permanent record of communication.
      </p>
    ),
  },
  {
    id: "permitted-use",
    title: "Permitted Use",
    body: (
      <p>
        You may use NoTraceChat for lawful personal, professional, or organizational communication.
        You are responsible for your own conduct and content within any dashboard you create or
        join.
      </p>
    ),
  },
  {
    id: "prohibited",
    title: "Prohibited Activities",
    body: (
      <>
        <p>You agree not to use NoTraceChat to:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Send illegal, harassing, threatening, or abusive content.</li>
          <li>Share content that infringes intellectual property or privacy rights.</li>
          <li>Distribute malware, phishing links, or other harmful material.</li>
          <li>Attempt to compromise, probe, or overload the service or its infrastructure.</li>
          <li>Circumvent rate limits, PIN protection, or expiration behavior.</li>
        </ul>
      </>
    ),
  },
  {
    id: "temporary-nature",
    title: "Temporary Nature of the Service",
    body: (
      <p>
        Dashboards, conversations, and messages are temporary by design. When a dashboard expires or
        is ended, its active data is removed. NoTraceChat cannot restore expired sessions or recover
        deleted content.
      </p>
    ),
  },
  {
    id: "responsibilities",
    title: "User Responsibilities",
    body: (
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>Choose and safeguard your dashboard PIN.</li>
          <li>Share dashboard links and codes only with people you intend to converse with.</li>
          <li>End your dashboard when you no longer need it.</li>
          <li>Comply with all applicable local laws when using the service.</li>
        </ul>
      </>
    ),
  },
  {
    id: "privacy",
    title: "Privacy",
    body: (
      <p>
        Use of NoTraceChat is also governed by our{" "}
        <Link to="/privacy" className="underline underline-offset-4">Privacy Policy</Link>, which
        describes what limited data is processed and how it is handled.
      </p>
    ),
  },
  {
    id: "ip",
    title: "Intellectual Property",
    body: (
      <p>
        The NoTraceChat name, brand, and application are the property of their respective owners.
        You retain ownership of the content you send through the service; you grant us a limited
        right to process it solely to operate the service while the dashboard is active.
      </p>
    ),
  },
  {
    id: "availability",
    title: "Service Availability",
    body: (
      <p>
        NoTraceChat is provided on an "as available" basis. We do not guarantee uninterrupted or
        error-free operation, and the service may be modified or suspended at any time.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of Liability",
    body: (
      <p>
        To the maximum extent permitted by law, NoTraceChat and its maintainers are not liable for
        any indirect, incidental, special, or consequential damages arising from your use of the
        service, including loss of messages or session data.
      </p>
    ),
  },
  {
    id: "termination",
    title: "Termination",
    body: (
      <p>
        We may suspend or terminate access to the service for anyone who violates these terms or
        misuses the platform. You can stop using the service at any time by ending your dashboard or
        simply closing the tab.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to These Terms",
    body: (
      <p>
        We may update these terms as the service evolves. Updated terms take effect when posted on
        this page along with a new "last updated" date and version.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        Questions about these terms can be sent to the project maintainers. See also our{" "}
        <Link to="/privacy" className="underline underline-offset-4">Privacy Policy</Link>.
      </p>
    ),
  },
];

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "/terms" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: "/terms" }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage
      eyebrow="Terms"
      title="Terms of Service"
      intro={
        <p>
          Please read these terms carefully. They describe what NoTraceChat is, how you can use it,
          and the responsibilities that come with a temporary messaging platform.
        </p>
      }
      sections={sections}
      lastUpdated={LAST_UPDATED}
      version={VERSION}
    />
  );
}
