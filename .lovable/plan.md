# H4 Fix — Live chat reliability + presence

Scope: visitor chat (`/c/:dashboardId/:chatId`) and host dashboard (`/dashboard`). Everything runs on the existing capability-scoped broadcast channels (`chat:<chatId>`, `dash:<dashboardId>`) — no new DB tables, no new server surface except one broadcast on read.

## 1. Presence (who is here)

Use Supabase Realtime `presence` on the `chat:<chatId>` channel.
- Visitor tracks `{ role: "visitor" }` after subscribe.
- Host tracks `{ role: "host", convoId }` on the same chat channel when a conversation is selected.
- Each side derives `peerOnline` from `channel.presenceState()` and shows a green/gray dot in the header (visitor: "Host online / away"; host: "Visitor online / away").

## 2. Typing indicator

Client-to-client broadcast on `chat:<chatId>`, `event: "typing"`, payload `{ role, at }`.
- Debounced: only send when the composer transitions empty→typing, then throttle to ≤1/2s while typing, and send a `stop` after 3s of inactivity or on send/blur.
- Receiver shows "…is typing" for 4s max after last event; auto-clears.

Broadcasting from the client is safe here — topic names are unguessable capability tokens; the visitor cookie / host session already gate who knows them.

## 3. Read receipts

Server-side, extend `markConversationRead` to broadcast `{ event: "read", at }` on `chat:<conversationId>` after the DB update.
- Visitor listens and shows "Seen" under the last visitor message whose `created_at <= at`.
- Host UI already calls `markConversationRead` on open + on new msg while focused; no client change needed there beyond the existing call.

## 4. Connection state

Both routes already read subscribe status; formalize it into a small state machine: `connecting | online | reconnecting | offline`.
- Track `navigator.onLine` + channel `status` callback.
- On transition to `online` from anything else, re-run the initial load (`listHostMessages` / `getVisitorChat`) to backfill anything missed while disconnected.
- Header shows a small pill: green "Live", amber "Reconnecting…", gray "Offline".

## 5. Offline queue + retry

Simple per-tab in-memory queue keyed by conversation:
- On `handleSend`, always append optimistic message (already done for visitor; add for host).
- Enqueue `{ clientId, body, attempts }` and call the server fn.
- Wrap the call in retry-with-backoff (250ms → 500ms → 1s → 2s → 4s, cap 5 attempts) for network / 5xx errors. `RATE_LIMITED`, `CONVERSATION_CLOSED`, `DASHBOARD_EXPIRED`, and `UNAUTHORIZED` are terminal — do not retry.
- If offline, hold in queue; flush on `online` event or on channel resubscribe.
- Failed messages after max attempts get a small red retry chip on the bubble; click retries.

Persistence: queue lives in memory only. Privacy-first app; a refresh discards unsent drafts. Do not localStorage message bodies.

## Technical notes

Files touched:
- `src/lib/dashboards.functions.ts` — add `broadcast("read", …)` at the end of `markConversationRead`.
- `src/lib/chat-transport.ts` (new) — tiny helper: `sendWithRetry(fn, args, isTerminal)` and `TypingSignal` debouncer. Shared by both routes.
- `src/routes/c.$dashboardId.$chatId.tsx` — presence, typing, read-receipt listener, connection pill, host-optimistic send hookup, retry queue integration.
- `src/routes/dashboard.tsx` — presence on selected chat channel, typing broadcaster/listener, connection pill, optimistic send + retry for host, keep existing `markConversationRead`.

No DB migration. No new tables. No new server fns beyond the one-line broadcast addition.

## Out of scope (flag if you want)

- Cross-tab / cross-device persistence of the outbox (would need a table).
- Delivery receipts distinct from read receipts.
- Presence heartbeats across page reload gaps > Supabase's default presence timeout (~30s).
