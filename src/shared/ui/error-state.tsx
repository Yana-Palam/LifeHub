"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useTransition, type ReactNode } from "react";

import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";

/**
 * Екран помилки (DESIGN.md §7): картка порожнього стану з дією «Спробувати ще раз». Деталі помилки
 * не показуємо — вони в журналі сервера. `onRetry` — `retry` з error.tsx: заново запитує дані.
 */
export function ErrorState({ onRetry, showHome }: { onRetry: () => void; showHome: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert">
      <EmptyState
        icon={TriangleAlert}
        titleAs="h1"
        title="Не вдалося завантажити сторінку"
        description="Сталася помилка на нашому боці. Спробуйте ще раз трохи згодом."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              disabled={pending}
              onClick={() => startTransition(onRetry)}
              className="pressable font-extrabold"
            >
              {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
              {pending ? "Завантажуємо…" : "Спробувати ще раз"}
            </Button>
            {showHome ? (
              <Button
                type="button"
                variant="secondary"
                className="pressable font-bold"
                // Повне завантаження: працює й тоді, коли впав роутер чи layout.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                onClick={() => window.location.assign("/")}
              >
                На головну
              </Button>
            ) : null}
          </div>
        }
      />
    </div>
  );
}

/** Екран без навігації: картка по центру (помилка layout, входу, кореневого layout, 404). */
export function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center px-4 py-10">
      {children}
    </main>
  );
}
