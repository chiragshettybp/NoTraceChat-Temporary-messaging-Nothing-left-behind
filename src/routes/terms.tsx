import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/landing/ComingSoon";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms — NoTraceChat" },
      { name: "description", content: "Terms of use for NoTraceChat temporary messaging." },
    ],
  }),
  component: () => (
    <ComingSoon
      eyebrow="Terms"
      title="Terms of Service"
      description="Our terms of service will be published here."
    />
  ),
});
