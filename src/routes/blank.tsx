import { createFileRoute } from "@tanstack/react-router";
import { BlankPage } from "@/components/landing/BlankPage";

export const Route = createFileRoute("/blank")({
  head: () => ({
    meta: [
      { title: "Blank — NoTraceChat" },
      { name: "description", content: "Temporary blank page." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: BlankPageRoute,
});

function BlankPageRoute() {
  return <BlankPage />;
}
