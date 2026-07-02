import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/landing/ComingSoon";

export const Route = createFileRoute("/unlock")({
  head: () => ({
    meta: [
      { title: "Unlock Dashboard — NoTraceChat" },
      { name: "description", content: "Unlock an existing temporary dashboard with your 6-digit PIN." },
    ],
  }),
  component: () => (
    <ComingSoon
      eyebrow="Unlock"
      title="Unlock your dashboard"
      description="PIN entry to reopen an active dashboard is coming next."
    />
  ),
});
