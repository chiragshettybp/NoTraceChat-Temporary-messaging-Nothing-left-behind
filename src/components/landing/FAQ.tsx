import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { SectionHeader } from "./SectionHeader";

const faqs = [
  {
    q: "What is NoTraceChat?",
    a: "NoTraceChat is a privacy-first temporary messaging platform. You create a time-boxed dashboard, share a link, and receive anonymous conversations from anyone who opens it.",
  },
  {
    q: "Do I need an account?",
    a: "No. There are no accounts, emails, usernames, phone numbers, or passwords. A dashboard is protected by a 8-digit PIN of your choice.",
  },
  {
    q: "How long do chats last?",
    a: "As long as your dashboard is active. You choose the lifetime when you create it. Chats end when the dashboard expires, when you end it, or when you close an individual chat.",
  },
  {
    q: "What happens after expiration?",
    a: "When the dashboard expires or you manually end it, chats and associated data are removed from the application's active storage.",
  },
  {
    q: "Can multiple people chat with me?",
    a: "Yes. Every visitor who opens your link starts a separate anonymous conversation, all visible only inside your dashboard.",
  },
  {
    q: "Can I delete a conversation?",
    a: "Yes. You can close any individual chat at any time from the dashboard.",
  },
  {
    q: "Can I upload files?",
    a: "Yes. Files can be shared within a chat and are removed with the session.",
  },
  {
    q: "What happens when I end my dashboard?",
    a: "All conversations, files, and dashboard data are removed from active storage. The public chat link stops working immediately.",
  },
];

export function FAQ() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-20 sm:py-28">
      <SectionHeader eyebrow="FAQ" title="Frequently asked questions" />

      <Accordion type="single" collapsible className="mt-10">
        <div className="ds-surface divide-y divide-white/5 overflow-hidden">
          {faqs.map((f, i) => (
            <AccordionItem key={f.q} value={`item-${i}`} className="border-0 px-5">
              <AccordionTrigger className="py-4 ios-headline hover:no-underline">
                {f.q}
              </AccordionTrigger>
              <AccordionContent className="ios-body text-muted-foreground">
                {f.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </div>
      </Accordion>
    </section>
  );
}
