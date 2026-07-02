/**
 * System Feedback Engine
 * ----------------------
 * A single, semantic feedback surface for the whole app. Components emit
 * intent-level events ("selection", "confirm", "error", …). The engine maps
 * each event to:
 *
 *   1. an optional Web Vibration pattern (haptic hook on supported devices)
 *   2. a DOM `CustomEvent` dispatched on `window` (audio / native hooks)
 *   3. a subscriber callback list (in-app listeners, analytics, a11y announcer)
 *
 * The engine is intentionally silent on the web by default: no sounds are
 * played. Native shells / future platforms can subscribe and translate events
 * into system-native feedback without touching components.
 *
 * Accessibility: respects `prefers-reduced-motion` and any explicit user opt-out
 * via `feedback.setEnabled(false)`. Rapid repeats are throttled so long
 * sessions never fatigue the user.
 */

export type FeedbackEvent =
  // Low priority
  | "selection"
  | "hover"
  // Medium priority
  | "toggle"
  | "navigate"
  | "sheet-present"
  | "sheet-dismiss"
  | "search-activate"
  | "search-clear"
  | "menu-open"
  // Gesture
  | "drag-start"
  | "drag-snap"
  | "drag-threshold"
  | "drop"
  | "refresh"
  // High priority
  | "confirm"
  | "success"
  | "warning"
  | "error"
  | "delete"
  | "restore";

type Intensity = "light" | "medium" | "strong" | "error" | "success";

const INTENT: Record<FeedbackEvent, Intensity | null> = {
  selection: "light",
  hover: null,
  toggle: "light",
  navigate: "light",
  "sheet-present": "medium",
  "sheet-dismiss": "light",
  "search-activate": "light",
  "search-clear": "light",
  "menu-open": "medium",
  "drag-start": "light",
  "drag-snap": "light",
  "drag-threshold": "medium",
  drop: "medium",
  refresh: "medium",
  confirm: "medium",
  success: "success",
  warning: "medium",
  error: "error",
  delete: "medium",
  restore: "light",
};

// Vibration patterns in ms — restrained by design. Never used for hover/scroll.
const HAPTIC: Record<Intensity, number | number[]> = {
  light: 8,
  medium: 14,
  strong: 22,
  success: [10, 40, 10],
  error: [18, 40, 18],
};

type Listener = (event: FeedbackEvent, meta?: Record<string, unknown>) => void;

const listeners = new Set<Listener>();
let enabled = true;
const lastFired = new Map<FeedbackEvent, number>();
const MIN_INTERVAL_MS = 40; // throttle identical events

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function vibrate(pattern: number | number[]) {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* noop */
  }
}

export const feedback = {
  emit(event: FeedbackEvent, meta?: Record<string, unknown>) {
    if (!enabled) return;

    const now = performance.now();
    const prev = lastFired.get(event) ?? 0;
    if (now - prev < MIN_INTERVAL_MS) return;
    lastFired.set(event, now);

    const intensity = INTENT[event];

    // 1. Haptic hook (skipped under reduced-motion for non-critical events)
    if (intensity && !(prefersReducedMotion() && intensity !== "error")) {
      vibrate(HAPTIC[intensity]);
    }

    // 2. DOM event — audio/native shells can subscribe without imports
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("app:feedback", { detail: { event, intensity, meta } }),
      );
    }

    // 3. In-app subscribers
    listeners.forEach((fn) => {
      try {
        fn(event, meta);
      } catch {
        /* isolate */
      }
    });
  },

  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  setEnabled(next: boolean) {
    enabled = next;
  },

  isEnabled() {
    return enabled;
  },
};
