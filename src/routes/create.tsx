import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/landing/ComingSoon";

export const Route = createFileRoute("/create")({
  head: () => ({
    meta: [
      { title: "Create Dashboard — NoTraceChat" },
      { name: "description", content: "Create a temporary PIN-protected messaging dashboard." },
    ],
  }),
  component: () => (
    <ComingSoon
      eyebrow="Create"
      title="Create a temporary dashboard"
      description="Dashboard creation flow — PIN, lifetime, and shareable link — is being wired up next."
    />
  ),
});
