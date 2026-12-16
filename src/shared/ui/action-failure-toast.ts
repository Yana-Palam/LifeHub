import { toast } from "sonner";

import type { ActionFailure } from "@/shared/result";

/**
 * Toast про збій дії зі сторінки; для втраченої сесії — кнопка «Увійти» (нова вкладка). З відкритої
 * панелі чи діалогу — `FormErrorMessage` у ній: модальне вікно блокує натиск на toast.
 */
export function toastActionFailure(failure: ActionFailure | null): void {
  if (!failure) return;
  toast.error(
    failure.message,
    failure.kind === "session"
      ? {
          duration: 10_000,
          action: {
            label: "Увійти",
            onClick: () => window.open("/login", "_blank", "noopener"),
          },
        }
      : undefined,
  );
}
