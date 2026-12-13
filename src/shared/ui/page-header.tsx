import type { ReactNode } from "react";
import Link from "next/link";

import { LogoMark } from "@/shared/ui/logo-mark";

/**
 * Липка скляна шапка екрана з великим заголовком (H1) зліва і діями справа (DESIGN.md §5).
 * На телефоні (< 768 px) перед заголовком — знак LifeHub із посиланням на головну;
 * з 768 px його показує бічна панель.
 */
export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Додатковий рядок під заголовком (наприклад, вкладки підрозділів). */
  children?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-glass-border bg-glass pt-[env(safe-area-inset-top)] glass-blur">
      <div className="mx-auto flex max-w-[1200px] items-end justify-between gap-3 px-4 py-3 md:px-8 md:py-5">
        <div className="flex min-w-0 items-end gap-3">
          {/* Знак 28 px, зона дотику 44 px (p-2 з -m-2 не зсуває розкладку); центр — на рядку H1. */}
          <Link
            href="/"
            aria-label="LifeHub — на головну"
            className="-m-2 mb-[-5px] shrink-0 rounded-xl p-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:hidden"
          >
            <LogoMark className="size-7" />
          </Link>
          <div className="flex min-w-0 flex-col gap-0.5">
            {description ? (
              <p className="text-[13px]/[18px] font-semibold text-muted-foreground">
                {description}
              </p>
            ) : null}
            <h1 className="truncate text-[28px]/[34px] font-extrabold tracking-tight">{title}</h1>
          </div>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mx-auto max-w-[1200px] px-4 md:px-8">{children}</div> : null}
    </header>
  );
}
