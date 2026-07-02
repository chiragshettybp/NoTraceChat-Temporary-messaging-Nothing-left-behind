/**
 * Context-Aware UI Engine
 * ------------------------------------------------------------------
 * A lightweight ambient context every reusable component can read to
 * understand where it lives (screen, surface role, depth), what the
 * user is currently doing (idle / typing / searching / scrolling /
 * selecting), and how it should present itself (emphasis, density,
 * device). Values are exposed BOTH via React context (for logic) and
 * via `data-ui-*` attributes on the nearest scope element (so CSS can
 * adapt materials, spacing, and emphasis without prop drilling).
 *
 * The engine is intentionally passive: it publishes state, it never
 * redesigns anything. The interface simply becomes correct.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

export type UISurface =
  | "root"
  | "nav"
  | "sheet"
  | "dialog"
  | "toolbar"
  | "group"
  | "nested";

export type UIEmphasis = "primary" | "secondary" | "tertiary";
export type UIInteraction =
  | "idle"
  | "typing"
  | "searching"
  | "scrolling"
  | "selecting";
export type UIDevice = "touch" | "pointer";
export type UIDensity = "comfortable" | "compact";

export interface UIContextValue {
  screen: string;             // logical screen id, e.g. current tab
  surface: UISurface;         // where this subtree lives
  depth: number;              // 0 = root, +1 per nested provider
  emphasis: UIEmphasis;       // suggested visual weight for descendants
  interaction: UIInteraction; // what the user is doing right now
  device: UIDevice;           // input class
  density: UIDensity;         // suggested density
  reducedMotion: boolean;
  reducedTransparency: boolean;
  highContrast: boolean;
}

const defaultValue: UIContextValue = {
  screen: "root",
  surface: "root",
  depth: 0,
  emphasis: "primary",
  interaction: "idle",
  device: "touch",
  density: "comfortable",
  reducedMotion: false,
  reducedTransparency: false,
  highContrast: false,
};

const UIContext = createContext<UIContextValue>(defaultValue);

export function useUIContext() {
  return useContext(UIContext);
}

/** Detects environment-level signals (device, a11y prefs, interaction). */
function useEnvironment(scrollRef?: RefObject<HTMLElement | null>) {
  const [device, setDevice] = useState<UIDevice>("touch");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [interaction, setInteraction] = useState<UIInteraction>("idle");

  // Device + a11y — matchMedia is cheap and event-driven.
  useEffect(() => {
    const pointer = window.matchMedia("(pointer: fine)");
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const rt = window.matchMedia("(prefers-reduced-transparency: reduce)");
    const hc = window.matchMedia("(prefers-contrast: more)");
    const sync = () => {
      setDevice(pointer.matches ? "pointer" : "touch");
      setReducedMotion(rm.matches);
      setReducedTransparency(rt.matches);
      setHighContrast(hc.matches);
    };
    sync();
    pointer.addEventListener("change", sync);
    rm.addEventListener("change", sync);
    rt.addEventListener("change", sync);
    hc.addEventListener("change", sync);
    return () => {
      pointer.removeEventListener("change", sync);
      rm.removeEventListener("change", sync);
      rt.removeEventListener("change", sync);
      hc.removeEventListener("change", sync);
    };
  }, []);

  // Interaction — focus signals typing/searching; scroll signals scrolling.
  // We debounce scroll → idle so surrounding UI settles back naturally.
  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      setInteraction((cur) => (cur === "typing" || cur === "searching" ? cur : "scrolling"));
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        setInteraction((cur) => (cur === "scrolling" ? "idle" : cur));
      }, 180);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (t) clearTimeout(t);
    };
  }, [scrollRef]);

  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      const tag = t.tagName;
      const isSearch =
        (t as HTMLInputElement).type === "search" ||
        t.getAttribute("aria-label")?.toLowerCase().includes("search") ||
        t.getAttribute("role") === "searchbox";
      if (isSearch) setInteraction("searching");
      else if (tag === "INPUT" || tag === "TEXTAREA" || t.isContentEditable)
        setInteraction("typing");
    };
    const onBlur = () => setInteraction("idle");
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
    };
  }, []);

  return { device, reducedMotion, reducedTransparency, highContrast, interaction };
}

/**
 * Root provider — install once at the top of the app frame. Publishes
 * environment signals and stamps the frame element with `data-ui-*`
 * attributes so CSS can respond ambiently.
 */
export function UIRoot({
  screen,
  frameRef,
  scrollRef,
  children,
}: {
  screen: string;
  frameRef: RefObject<HTMLElement | null>;
  scrollRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const env = useEnvironment(scrollRef);

  // Publish attributes on the frame — CSS reads these ambiently.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    el.setAttribute("data-ui-screen", screen);
    el.setAttribute("data-ui-interaction", env.interaction);
    el.setAttribute("data-ui-device", env.device);
    if (env.reducedMotion) el.setAttribute("data-ui-reduced-motion", "");
    else el.removeAttribute("data-ui-reduced-motion");
    if (env.reducedTransparency) el.setAttribute("data-ui-reduced-transparency", "");
    else el.removeAttribute("data-ui-reduced-transparency");
    if (env.highContrast) el.setAttribute("data-ui-high-contrast", "");
    else el.removeAttribute("data-ui-high-contrast");
  }, [frameRef, screen, env.interaction, env.device, env.reducedMotion, env.reducedTransparency, env.highContrast]);

  const value = useMemo<UIContextValue>(
    () => ({
      ...defaultValue,
      screen,
      device: env.device,
      interaction: env.interaction,
      reducedMotion: env.reducedMotion,
      reducedTransparency: env.reducedTransparency,
      highContrast: env.highContrast,
    }),
    [screen, env.device, env.interaction, env.reducedMotion, env.reducedTransparency, env.highContrast],
  );

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

/**
 * Scope provider — mark a subtree's surface, emphasis, or density so
 * descendants automatically adapt. Nested scopes deepen `depth` and
 * inherit parent signals for anything left unspecified.
 */
export function UIScope({
  surface,
  emphasis,
  density,
  children,
}: {
  surface?: UISurface;
  emphasis?: UIEmphasis;
  density?: UIDensity;
  children: ReactNode;
}) {
  const parent = useUIContext();
  // Nested surfaces are quieter by default — hierarchy emerges automatically.
  const derivedEmphasis: UIEmphasis =
    emphasis ??
    (surface === "nested"
      ? parent.emphasis === "primary"
        ? "secondary"
        : "tertiary"
      : parent.emphasis);

  const value = useMemo<UIContextValue>(
    () => ({
      ...parent,
      surface: surface ?? parent.surface,
      emphasis: derivedEmphasis,
      density: density ?? parent.density,
      depth: parent.depth + 1,
    }),
    [parent, surface, derivedEmphasis, density],
  );

  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute("data-ui-surface", value.surface);
    el.setAttribute("data-ui-emphasis", value.emphasis);
    el.setAttribute("data-ui-density", value.density);
    el.setAttribute("data-ui-depth", String(value.depth));
  }, [value.surface, value.emphasis, value.density, value.depth]);

  return (
    <UIContext.Provider value={value}>
      <div ref={ref} className="contents">
        {children}
      </div>
    </UIContext.Provider>
  );
}
