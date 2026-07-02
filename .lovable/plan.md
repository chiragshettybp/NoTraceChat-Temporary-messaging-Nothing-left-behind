# NoTraceChat Super Admin (`/onlyadmin`) — Phased Build Plan

A private, production-grade operations console. Fully wired to Supabase, no mocks, no placeholders. Split into sequential phases so each ships working and I can verify before moving on.

Before Phase A begins I will ask you for:
- **Admin Email**
- **Admin 6-digit PIN**
Both stored server-side only: PIN hashed with Argon2id (bcrypt fallback if Argon2 is unavailable on the Workers runtime), never in the frontend, never in logs.

---

## Phase A — Foundation: DB schema, auth, layout, route guard
Everything below sits under `/onlyadmin` and is invisible to normal users.

- Migration: `admin_users`, `admin_sessions`, `admin_audit_log`, `admin_settings` (singleton), `ip_records`, `ip_blocks`, `rate_limit_config`, `security_events`, `platform_metrics_daily`, `cleanup_jobs`. RLS: **deny-all to anon/authenticated**; only `service_role`. Grants + policies in the same migration.
- Server functions in `src/lib/admin.functions.ts` (public: `adminLogin`, `adminLogout`) and `src/lib/admin.server.ts` (internal helpers: `requireAdmin`, `writeAudit`, Argon2id hash/verify).
- Session: httpOnly encrypted cookie via `useSession` (`SESSION_SECRET`), separate name `ntc_admin`, 30-min sliding expiry, rotates on privilege actions.
- Middleware: `requireAdminMiddleware` for all admin server fns; rate-limit login (5/15min per IP, exponential backoff, 15-min lock after 10 fails).
- Routes: `src/routes/onlyadmin/route.tsx` (layout + gate, `ssr:false`, redirects to `/onlyadmin/login`), `src/routes/onlyadmin/login.tsx`, `src/routes/onlyadmin/index.tsx` (stub → filled in Phase B). Sidebar shell with nav to every future page (disabled links until phase reached — no "coming soon" copy shown to real users, but you'll see the plan structure).
- Seed admin: one-time secure server fn invoked with your provided email+PIN.
- `robots.txt`: disallow `/onlyadmin`.

## Phase B — Overview Dashboard (`/onlyadmin`)
All 19 metric cards, live. SQL aggregates + realtime subscriptions on `dashboards`, `conversations`, `messages`, `cleanup_jobs`, `ip_blocks`. Server health card pings DB/Storage/Realtime. 10s polling fallback for aggregate counters.

## Phase C — Dashboard Management (`/onlyadmin/dashboards`, `/:dashboardId`)
List with server-side search/filter/sort/pagination, realtime updates. Detail page: conversations, messages, files, storage, timeline, cleanup status. Actions: extend expiration, end, force delete, export JSON. Every action writes to `admin_audit_log`.

## Phase D — Conversations + Messages + Files (`/onlyadmin/conversations`, `/:id`, `/messages`, `/files`)
Cross-dashboard views with virtualization (react-window) for large lists. Message viewer with attachment previews. File ops: signed download, inspect, delete, bulk delete, force delete. Realtime.

## Phase E — Storage + Cleanup (`/onlyadmin/storage`, `/onlyadmin/cleanup`)
Bucket/folder browser (Supabase Storage API), orphan detector (files without message row, messages without conversation, conversations without dashboard). Cleanup queue table + worker server fn triggered by pg_cron every 5 min; retry/force/repair actions. Failed job inspector.

## Phase F — IP Management + Rate Limits (`/onlyadmin/ip-management`, `/onlyadmin/rate-limits`)
- IP records auto-populated by a new `logRequest` middleware attached to public server fns (createDashboard, join, message send, upload).
- Block/unblock/temp/permanent/whitelist with expiration + notes; enforced in the same middleware.
- Rate-limit config table read at request time (cached 30s); editable form applies immediately.

## Phase G — Security Center + Activity Timeline (`/onlyadmin/security`, `/onlyadmin/activity`)
`security_events` populated by detectors: failed admin logins, flood (>N msgs/min), enumeration (>N 404 chat lookups/min), large uploads, storage abuse. Review/dismiss/block/whitelist actions. Activity timeline = unified feed from `admin_audit_log` + `security_events` + key domain events, realtime.

## Phase H — Realtime Monitor + Analytics (`/onlyadmin/realtime`, `/onlyadmin/analytics`)
Realtime: presence channels, active WS count, events/sec (server-side counter). Analytics: daily rollup job → `platform_metrics_daily`; charts with Recharts (already available), custom date range, CSV export.

## Phase I — System + Logs (`/onlyadmin/system`, `/onlyadmin/logs`)
System health checks (Supabase ping, cron last-run via existing `health_cron_last_run`, storage probe, latency). Logs viewer over `admin_audit_log`, `security_events`, `cleanup_jobs`, with search/filter/export/retention setting.

## Phase J — Settings + Profile + Global Search + Notifications
- `/onlyadmin/settings`: platform name, maintenance mode (gate all public routes when on), default/max dashboard duration, max file size, allowed types, cleanup schedule, security config. Persisted to `admin_settings`, hot-reloaded.
- `/onlyadmin/profile`: change PIN (re-verify old), session list + revoke, recent logins.
- Global search bar (⌘K) hitting dashboards/conversations/messages/files/IPs/logs via a single server fn.
- Realtime toast notifications from `security_events` + critical `admin_audit_log` entries.

## Phase K — Roles scaffolding + hardening pass
- `admin_role` enum (`super_admin`, `moderator`, `readonly`, `support`) on `admin_users` + `has_admin_role()` security-definer fn; every admin server fn checks required role (initial account = `super_admin`).
- Final pass: CSRF on all mutating admin fns, input validation (Zod) everywhere, output sanitization, audit-log coverage check, index review for large-table queries, pagination/virtualization QA, `noindex` headers, `robots.txt` verified.

---

## Technical notes

- All admin logic in `createServerFn` with `requireAdminMiddleware`; `supabaseAdmin` loaded inside handlers only.
- Every mutation → `admin_audit_log` (actor, action, target, before/after JSON, IP, UA).
- Argon2id via `@node-rs/argon2` if it runs on Workers; otherwise `bcryptjs` at cost 12 (documented in code).
- Realtime: subscribe in `useEffect`, cleanup on unmount; per-page channels, no globals.
- Virtualization for any list expected >200 rows.
- No `anon` grants added anywhere in this module.

---

**Please confirm and I'll start Phase A. When you approve, reply with your Admin Email and 6-digit PIN (I'll request them via the secure secret form so they never appear in chat).**
