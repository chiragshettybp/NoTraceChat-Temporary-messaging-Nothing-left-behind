import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/landing/ComingSoon";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — NoTraceChat" },
      { name: "description", content: "The philosophy behind NoTraceChat — temporary, anonymous conversations." },
    ],
  }),
  component: () => (
    <ComingSoon
      eyebrow="About"
      title="About NoTraceChat"
      description="More about the project and the team is coming soon."
    />
  ),
});
