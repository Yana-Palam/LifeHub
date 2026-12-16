"use client";

import { usePathname } from "next/navigation";

import { CenteredScreen, ErrorState } from "@/shared/ui/error-state";

/** Помилка поза сторінкою застосунку: layout (перевірка сесії без доступу до БД) або вхід. */
export default function RootError({ retry }: { error: unknown; retry: () => void }) {
  const pathname = usePathname();
  return (
    <CenteredScreen>
      <ErrorState onRetry={retry} showHome={pathname !== "/"} />
    </CenteredScreen>
  );
}
