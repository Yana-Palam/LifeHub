import Link from "next/link";

import { cn } from "@/shared/lib/utils";

/** Підрозділи «Фінансів» (макет Transactions: чипи під заголовком). */
const FINANCE_TABS = [
  { href: "/finance", label: "Операції" },
  { href: "/finance/accounts", label: "Рахунки" },
  { href: "/finance/categories", label: "Категорії" },
] as const;

export type FinanceTabHref = (typeof FINANCE_TABS)[number]["href"];

/** Чипи розділів фінансів під заголовком; горизонтальна прокрутка на телефоні (DESIGN.md §6). */
export function FinanceTabs({ active }: { active: FinanceTabHref }) {
  return (
    <nav aria-label="Розділи фінансів" className="-mx-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
      <ul className="flex gap-2">
        {FINANCE_TABS.map(({ href, label }) => {
          const current = href === active;
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-11 pressable items-center rounded-full px-4 text-[13px] font-bold focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                  current
                    ? "bg-foreground text-background"
                    : "border bg-card text-foreground hover:bg-accent",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
