import { createFileRoute } from "@tanstack/react-router";
import { UIFoundation } from "@/components/UIFoundation";

export const Route = createFileRoute("/ui")({
  head: () => ({
    meta: [
      { title: "UI Foundation — Design System Starter" },
      { name: "description", content: "A reusable UI foundation showcasing every primitive, state, and interaction." },
    ],
  }),
  component: UIFoundation,
});
