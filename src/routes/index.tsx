import { createFileRoute } from "@tanstack/react-router";
import { UIFoundation } from "@/components/UIFoundation";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "UI Foundation — Design System Starter" },
      { name: "description", content: "A reusable UI foundation showcasing every primitive, state, and interaction — ready to copy into your next project." },
      { property: "og:title", content: "UI Foundation — Design System Starter" },
      { property: "og:description", content: "A reusable UI foundation showcasing every primitive, state, and interaction — ready to copy into your next project." },
    ],
  }),
  component: UIFoundation,
});
