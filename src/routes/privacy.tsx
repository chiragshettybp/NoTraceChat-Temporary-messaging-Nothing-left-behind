import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/landing/ComingSoon";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — NoTraceChat" },
      { name: "description", content: "How NoTraceChat handles data for temporary, anonymous conversations." },
    ],
  }),
  component: () => (
    <ComingSoon
      eyebrow="Privacy"
      title="Privacy Policy"
      description="Our full privacy statement is being finalized."
    />
  ),
});
