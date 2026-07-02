// Minimal structured logger. One-line JSON so Cloudflare Worker logs are
// queryable via `stack_modern--server-function-logs` or Logpush.
// Never log PINs, session cookies, dashboard_ids, message bodies, or IPs.

type Level = "info" | "warn" | "error";

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
