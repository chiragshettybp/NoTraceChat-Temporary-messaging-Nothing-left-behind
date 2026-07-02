import { createMiddleware } from "@tanstack/react-start";
import { getRequest, getRequestHost } from "@tanstack/react-start/server";

/**
 * CSRF protection for server functions.
 *
 * Server functions are same-origin JSON POSTs that ride on the ntc_session /
 * ntc_visitor cookies. Without this check a malicious page could
 * fetch('/_serverFn/...', { credentials: 'include' }) from another tab and
 * act as the host (end the dashboard, send messages, etc.).
 *
 * We enforce two independent signals:
 *   1. Sec-Fetch-Site MUST be 'same-origin' (or absent for very old browsers,
 *      in which case we fall back to Origin/Referer).
 *   2. Origin (or Referer) host MUST match the request host.
 *
 * Simple GETs from <img>/<link> can't reach server-fn endpoints because
 * TanStack rejects the wrong method, so we only need to guard state-changing
 * verbs — but checking every method is cheaper and safer.
 */
export const csrfGuard = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const request = getRequest();
    const method = request.method.toUpperCase();

    // Safe methods: no state change, no CSRF risk.
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      return next();
    }

    const secFetchSite = request.headers.get("sec-fetch-site");
    const origin = request.headers.get("origin");
    const referer = request.headers.get("referer");
    const host = getRequestHost();

    // Modern browsers: trust Sec-Fetch-Site.
    if (secFetchSite) {
      if (secFetchSite !== "same-origin" && secFetchSite !== "none") {
        throw new Response("CSRF: cross-site request rejected", { status: 403 });
      }
    }

    // Origin/Referer host check (defense in depth + legacy browsers).
    const sourceUrl = origin ?? referer;
    if (sourceUrl) {
      try {
        const sourceHost = new URL(sourceUrl).host;
        if (sourceHost !== host) {
          throw new Response("CSRF: origin mismatch", { status: 403 });
        }
      } catch {
        throw new Response("CSRF: invalid origin", { status: 403 });
      }
    } else if (!secFetchSite) {
      // No Sec-Fetch-Site AND no Origin/Referer — reject.
      throw new Response("CSRF: missing origin", { status: 403 });
    }

    return next();
  },
);
