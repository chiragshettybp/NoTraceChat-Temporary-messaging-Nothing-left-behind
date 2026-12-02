# Architecture rules

- Unlock visitor alert audio through a dashboard click using `useVisitorSound`; deduplicate arrivals with `VisitorArrivals` across realtime and polling so existing chats and repeated events never ring.

- Keep closed visitor-chat navigation in `src/lib/visitor-navigation.ts` so the same-dashboard destination and history replacement are independently testable.- Store the visitor chat theme as `settings.lightTheme` on the dashboard and apply it via `useVisitorTheme` (`src/lib/visitor-theme.ts`, toggles `html.theme-light`); why: reuses existing settings saving with no schema change, and keeps the light look token-driven in `src/styles.css`.
