import { createMiddleware } from "@tanstack/react-start";

function csrfRejected(reason: string): never {
  const error = new Error(`CSRF_REJECTED: ${reason}`);
  (error as Error & { statusCode?: number }).statusCode = 403;
  throw error;
}

function addHeaderHosts(hosts: Set<string>, value: string | null) {
  if (!value) return;
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((host) => hosts.add(host));
}

function forwardedHost(forwarded: string | null): string | null {
  if (!forwarded) return null;
  const first = forwarded.split(",")[0];
  const match = /(?:^|;)\s*host=([^;]+)/i.exec(first);
  return match?.[1]?.replace(/^"|"$/g, "") ?? null;
}

/**
 * CSRF protection for server functions.
 *
 * Server functions are same-origin JSON POSTs that ride on the ntc_session /
 * ntc_visitor cookies. Without this check a malicious page could
 * fetch('/_serverFn/...', { credentials: 'include' }) from another tab and
 * act as the host (end the dashboard, send messages, etc.).
 *
 * We enforce Sec-Fetch-Site when the browser sends it. Older browsers fall
 * back to an Origin/Referer host check. The fallback accepts forwarded hosts
 * because Lovable preview/published traffic can arrive behind a proxy where the
 * internal request host differs from the public browser origin.
 *
 * Simple GETs from <img>/<link> can't reach server-fn endpoints because
 * TanStack rejects the wrong method, so we only need to guard state-changing
 * verbs — but checking every method is cheaper and safer.
 */
export const csrfGuard = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const { getRequest, getRequestHost } = await import("@tanstack/react-start/server");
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

    // Modern browsers: trust Sec-Fetch-Site. Do not also require Origin/Host
    // equality here; preview/proxy deployments may legitimately rewrite Host,
    // which was surfacing to the app as Error: [object Response].
    if (secFetchSite) {
      if (secFetchSite !== "same-origin" && secFetchSite !== "none") {
        csrfRejected("cross-site request rejected");
      }
      return next();
    }

    // Origin/Referer host check for legacy clients without Sec-Fetch-Site.
    const sourceUrl = origin ?? referer;
    if (sourceUrl) {
      try {
        const sourceHost = new URL(sourceUrl).host;
        const allowedHosts = new Set<string>();
        allowedHosts.add(host);
        allowedHosts.add(new URL(request.url).host);
        addHeaderHosts(allowedHosts, request.headers.get("host"));
        addHeaderHosts(allowedHosts, request.headers.get("x-forwarded-host"));
        addHeaderHosts(allowedHosts, request.headers.get("x-original-host"));
        addHeaderHosts(allowedHosts, forwardedHost(request.headers.get("forwarded")));
        if (!allowedHosts.has(sourceHost)) csrfRejected("origin mismatch");
      } catch {
        csrfRejected("invalid origin");
      }
    } else {
      // No Sec-Fetch-Site AND no Origin/Referer — reject.
      csrfRejected("missing origin");
    }

    return next();
  },
);
