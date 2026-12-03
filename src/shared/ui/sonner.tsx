"use client";

import { useTheme } from "next-themes";
import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { DESKTOP_MEDIA_QUERY, useMediaQuery } from "@/shared/hooks/use-media-query";

const MOBILE_OFFSET = { bottom: "calc(6rem + env(safe-area-inset-bottom))" };

/**
 * Повідомлення (DESIGN.md §6): знизу по центру на телефоні — над плаваючою нижньою панеллю,
 * справа знизу на desktop; 4 с. Кольори — токени теми.
 */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  const desktop = useMediaQuery(DESKTOP_MEDIA_QUERY);

  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position={desktop ? "bottom-right" : "bottom-center"}
      duration={4000}
      // < 768 px: над нижньою панеллю (68 px + відступ 12 px + безпечна зона). Sonner сам
      // перемикає offset/mobileOffset на 600 px, тож задаємо обидва.
      offset={desktop ? undefined : MOBILE_OFFSET}
      mobileOffset={MOBILE_OFFSET}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as CSSProperties
      }
      toastOptions={{ classNames: { toast: "font-sans font-semibold shadow-glass" } }}
      {...props}
    />
  );
}
