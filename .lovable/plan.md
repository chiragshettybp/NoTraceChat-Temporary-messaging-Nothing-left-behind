# Mobile-First Redesign Sprint — Execution Plan

I'll ship this in small, independently verifiable slices so the app never breaks between turns. Each slice ends with a working build you can review on a phone preview.

## Foundations (Slice 0 — first turn)
- Add layout primitives in `src/components/layout/`:
  - `Screen` (uses `100dvh`, safe-area insets, no horizontal overflow)
  - `Stack` / `Section` (fluid spacing tokens)
  - `BottomSheet` wrapper around shadcn `Sheet` for mobile dialogs
- Add fluid typography + spacing tokens to `src/styles.css` (`clamp()` for h1/h2/body, `--space-*` scale).
- Add `.no-zoom-input` utility (font-size ≥ 16px) + global `touch-manipulation`.
- Tighten `MobileNav` to 48px tap targets, active state, safe-area bottom.

## Slice 1 — Auth (`/auth`)
- Vertically centered, full-width form, large logo, 48px inputs, password visibility toggle, full-width Google button, proper `inputMode`/`autoComplete`.

## Slice 2 — Dashboard + Resume List (`/resumes`)
- Single-column cards with name, updated-at, template, ATS score, AI badge.
- Sticky search bar, FAB "New Resume", inline quick-action buttons (Open / Duplicate / Export / Delete) — no dropdown menus on mobile.

## Slice 3 — Resume Editor (`/`)
- Accordion sections (one open at a time), sticky section nav chips, sticky save indicator, large form controls.
- Editor/Preview tab toggle already exists — polish with smooth transitions.

## Slice 4 — Resume Preview
- Fullscreen preview sheet with pinch + double-tap zoom (CSS `touch-action: pinch-zoom`), sticky controls, fit-to-width by default.

## Slice 5 — Templates (`/templates`)
- Swipeable horizontal snap carousel on mobile (`snap-x snap-mandatory`), full-width previews, tap to select, scroll position preserved.

## Slice 6 — AI Resume Tailor (`/ai-resume`)
- Convert side-by-side panels into 6-step wizard on mobile (Choose Resume → JD → Settings → Generate → Results → Save). Desktop keeps current multi-panel layout via `md:` breakpoints.
- Sticky step header + bottom primary action.

## Slice 7 — ATS Checker
- Sticky score summary, collapsible section cards, wrapping keyword chips.

## Slice 8 — History & Compare
- Swipe-friendly history cards with inline action bar; comparison stacks vertically on mobile.

## Slice 9 — Dialogs & Forms global pass
- Convert remaining `Dialog` usages on mobile to bottom sheets via the new primitive.
- Audit every `<input>`/`<textarea>` for `inputMode`, `autoComplete`, 16px font-size.

## Slice 10 — QA + Audit Report
- Playwright pass at 320, 375, 390, 430, 768 px capturing each route; fix overflow / clipped controls / safe-area issues found.
- Deliver `MOBILE_AUDIT.md` with pages reviewed, fixes, remaining low-pri items.

## Technical notes
- Tailwind v4: use `bg-linear-to-*`, `shrink-0`, `min-w-0`, `grid-cols-[minmax(0,1fr)_auto]` patterns; no `tailwind.config.js`.
- Reuse existing Zustand store and server functions — no business-logic changes.
- Keep desktop layouts behind `md:`/`lg:` so this is purely additive at larger breakpoints.
- No new dependencies expected; if a gesture lib is needed for pinch-zoom I'll use native CSS `touch-action` first.

## What I need from you
Approve and I'll start with **Slice 0 + Slice 1** in the next turn. After each slice I'll pause briefly so you can sanity-check on your phone before I move to the next.