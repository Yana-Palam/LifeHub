"use client";

import { CenteredScreen, ErrorState } from "@/shared/ui/error-state";
import { ThemeProvider } from "@/shared/ui/theme-provider";

import { manrope } from "./fonts";
import "./globals.css";

/**
 * Останній рубіж: помилка кореневого layout. Замінює весь документ, тож має власні стилі, шрифт і
 * тему. Роутер міг впасти — «Спробувати ще раз» перезавантажує сторінку.
 */
export default function GlobalError() {
  return (
    <html lang="uk" className={`${manrope.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <title>Помилка · LifeHub</title>
        <ThemeProvider>
          <CenteredScreen>
            <ErrorState onRetry={() => window.location.reload()} showHome />
          </CenteredScreen>
        </ThemeProvider>
      </body>
    </html>
  );
}
