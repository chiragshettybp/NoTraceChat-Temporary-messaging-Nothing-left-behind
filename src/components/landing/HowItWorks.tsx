import { LayoutDashboard, Link2, MessagesSquare, Trash2 } from "lucide-react";
import { SectionHeader } from "./SectionHeader";

const steps = [
  {
    icon: LayoutDashboard,
    tint: "tint-indigo",
    title: "Create Dashboard",
    body: "Choose a lifetime and a 8-digit PIN. Your temporary dashboard is ready in seconds.",
  },
  {
    icon: Link2,
    tint: "tint-blue",
    title: "Generate Link",
    body: "A unique public chat link is generated for you to share anywhere.",
  },
  {
    icon: MessagesSquare,
    tint: "tint-teal",
    title: "Receive Chats",
    body: "Every visitor starts a separate anonymous conversation, visible only in your dashboard.",
  },
  {
    icon: Trash2,
    tint: "tint-pink",
    title: "Everything Disappears",
    body: "When your dashboard expires or you end it, chats and files are removed from active storage.",
  },
];

export function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
      <SectionHeader
        eyebrow="How it works"
        title="Four steps. No accounts. No trace."
        subtitle="A workflow designed around temporary sessions from the ground up."
      />

      <ol className="relative mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="lg-regular relative p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className={`ds-tile ${s.tint}`}>
                <s.icon className="h-4 w-4 text-white" />
              </span>
              <span className="ios-caption-2 text-muted-foreground/70">
                STEP {String(i + 1).padStart(2, "0")}
              </span>
            </div>
            <h3 className="ios-headline">{s.title}</h3>
            <p className="mt-1.5 ios-footnote text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
