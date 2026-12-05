# Architecture rules

- Render host and visitor message text through shared `MessageBody` with HTTP(S)-only linkify detection; why: keeps safe clickable links consistent across both views.

- Unlock visitor alert audio through a dashboard click using `useVisitorSound`; deduplicate arrivals with `VisitorArrivals` across realtime and polling so existing chats and repeated events never ring.

- Keep closed visitor-chat navigation in `src/lib/visitor-navigation.ts` so the same-dashboard destination and history replacement are independently testable.- Store the visitor chat theme as `settings.lightTheme` on the dashboard and apply it via `useVisitorTheme` (`src/lib/visitor-theme.ts`, toggles `html.theme-light`); why: reuses existing settings saving with no schema change, and keeps the light look token-driven in `src/styles.css`.
- Saved replies stored in dashboards.settings.savedReplies as {tag,text} (legacy strings normalized in readReplies); opening message in settings.welcomeMessage, inserted as a host message by startVisitorChat; why: no schema change, host-session protected.
- Visitor chat always shows the company as online (product rule: never show "away" to visitors).

- Keep host inbox and session configuration as in-route dashboard views; why: preserves the frozen URLs and avoids popup forms while keeping conversation controls reachable on phones.
