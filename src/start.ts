import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { csrfGuard } from "./lib/csrf-middleware";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof Response) throw error;
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Global response hardening: prevent capability-in-URL leakage via referrer,
// and stop intermediaries/browsers from caching sensitive HTML/RPC responses.
const responseHardening = createMiddleware().server(async ({ next }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Referrer-Policy", "no-referrer");
  setResponseHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  setResponseHeader("X-Content-Type-Options", "nosniff");
  return next();
});

export const startInstance = createStart(() => ({
  functionMiddleware: [csrfGuard, attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, responseHardening],
}));
