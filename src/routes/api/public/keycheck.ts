import { createFileRoute } from "@tanstack/react-router";

// Temporary diagnostic. Reveals ONLY key format prefix (never the key itself).
function fmt(v: string | undefined) {
  if (!v) return null;
  return { len: v.length, prefix: v.slice(0, 12), looksLikeJwt: v.split(".").length === 3 };
}

export const Route = createFileRoute("/api/public/keycheck")({
  server: {
    handlers: {
      GET: async () => {
        return Response.json({
          SUPABASE_URL: !!process.env.SUPABASE_URL,
          SUPABASE_SERVICE_ROLE_KEY: fmt(process.env.SUPABASE_SERVICE_ROLE_KEY),
          NTC_SUPABASE_SERVICE_ROLE_KEY: fmt(process.env.NTC_SUPABASE_SERVICE_ROLE_KEY),
          SUPABASE_PUBLISHABLE_KEY: fmt(process.env.SUPABASE_PUBLISHABLE_KEY),
        });
      },
    },
  },
});
