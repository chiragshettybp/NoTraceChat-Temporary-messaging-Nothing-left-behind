import {
  Bell,
  Clock,
  Eye,
  FileUp,
  LayoutDashboard,
  Link2,
  MessagesSquare,
  QrCode,
  Radio,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react";
import { SectionHeader } from "./SectionHeader";

const features = [
  { icon: LayoutDashboard, tint: "tint-indigo", title: "Temporary dashboards", body: "Every dashboard is time-boxed and PIN-protected." },
  { icon: UserX, tint: "tint-purple", title: "Anonymous conversations", body: "Visitors chat without profiles, usernames, or accounts." },
  { icon: Radio, tint: "tint-green", title: "Realtime messaging", body: "Instant delivery with low-latency updates." },
  { icon: MessagesSquare, tint: "tint-blue", title: "Multiple simultaneous chats", body: "Handle many conversations from a single dashboard." },
  { icon: Clock, tint: "tint-orange", title: "Automatic expiration", body: "Choose the lifetime — it self-terminates when it's up." },
  { icon: Trash2, tint: "tint-pink", title: "Manual chat deletion", body: "End any conversation on your terms, at any time." },
  { icon: Link2, tint: "tint-teal", title: "Shareable chat links", body: "One link per dashboard — share it anywhere." },
  { icon: QrCode, tint: "tint-cyan", title: "QR code sharing", body: "Let people scan straight into a conversation with you." },
  { icon: FileUp, tint: "tint-yellow", title: "Temporary file sharing", body: "Send files that live only for the session." },
  { icon: Bell, tint: "tint-red", title: "Typing indicators", body: "See when the other side is actively writing." },
  { icon: Eye, tint: "tint-mint", title: "Online presence", body: "Know at a glance who is currently connected." },
  { icon: ShieldCheck, tint: "tint-gray", title: "Privacy-first architecture", body: "Minimal data by design — nothing kept longer than needed." },
];

export function Features() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
      <SectionHeader
        eyebrow="Features"
        title="Everything you need. Nothing you don't."
        subtitle="A focused feature set built around temporary, anonymous conversations."
      />

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="lg-thin group p-5 transition-native hover:brightness-110">
            <span className={`ds-tile ${f.tint} mb-4 inline-flex`}>
              <f.icon className="h-4 w-4 text-white" />
            </span>
            <h3 className="ios-headline">{f.title}</h3>
            <p className="mt-1.5 ios-footnote text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
