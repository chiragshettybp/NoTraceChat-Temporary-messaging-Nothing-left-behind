import { Check } from "lucide-react";
import { SectionHeader } from "./SectionHeader";

const points = [
  "No accounts",
  "No usernames",
  "No phone numbers",
  "No email addresses",
  "Temporary sessions",
  "Automatic expiration",
  "Minimal stored information",
  "8-digit PIN access only",
];

export function PrivacySection() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
      <div className="lg-material overflow-hidden p-6 sm:p-10">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <SectionHeader
              center={false}
              eyebrow="Why NoTraceChat"
              title="A messaging surface designed to forget."
              subtitle="We collect only what's required to run a temporary conversation — and it goes away with the session."
            />
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {points.map((p) => (
              <li
                key={p}
                className="ds-surface flex items-center gap-3 rounded-2xl px-4 py-3"
              >
                <span className="ds-tile tint-green">
                  <Check className="h-4 w-4 text-white" />
                </span>
                <span className="ios-subhead">{p}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
