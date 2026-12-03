"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Межа desktop-розкладки (бічна панель замість нижньої, DESIGN.md §5) — Tailwind `md`. */
export const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

/**
 * Чи відповідає вікно медіазапиту. На сервері й під час гідрації — `false` (телефон спершу),
 * далі значення оновлюється за подіями `change`.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
