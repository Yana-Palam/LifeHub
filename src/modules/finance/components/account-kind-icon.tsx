import { Banknote, CreditCard, PiggyBank, type LucideIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";

import type { AccountKind } from "../domain/account";

const KIND_ICONS: Readonly<Record<AccountKind, LucideIcon>> = {
  cash: Banknote,
  bank: CreditCard,
  savings: PiggyBank,
};

/** Іконка типу рахунку в колі 40 px (DESIGN.md §4). Тип дублюється текстом поруч. */
export function AccountKindIcon({ kind, className }: { kind: AccountKind; className?: string }) {
  const Icon = KIND_ICONS[kind];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}
