"use client";

import { usePathname } from "next/navigation";

import { ErrorState } from "@/shared/ui/error-state";

/**
 * Неочікувана помилка сторінки застосунку (TECHNICAL_PLAN §10): навігація й «Нова операція» лишаються,
 * бо вони в layout. Помилку самого layout ловить `app/error.tsx`.
 */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-8 md:py-8">
      <ErrorState onRetry={retry} showHome={pathname !== "/"} />
    </div>
  );
}
