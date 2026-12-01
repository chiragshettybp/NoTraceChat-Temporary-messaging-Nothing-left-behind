import { useEffect } from "react";

/** Applies the dashboard owner's chosen visitor theme to the page while mounted. */
export function useVisitorTheme(light: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("theme-light", light);
    return () => root.classList.remove("theme-light");
  }, [light]);
}
