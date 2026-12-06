// Рахунок — доменні типи без I/O (FIN-1, FIN-2; TECHNICAL_PLAN §7.1). Баланс тут не зберігається:
// він обчислюється з початкового балансу й транзакцій (PRODUCT §10.2, день 13).
import type { IsoDate } from "@/shared/dates";
import type { Kopecks } from "@/shared/money";

/** Типи рахунку в порядку показу у формі. Збігаються з enum `AccountKind` у schema.prisma. */
export const ACCOUNT_KINDS = ["cash", "bank", "savings"] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_KIND_LABELS: Readonly<Record<AccountKind, string>> = {
  cash: "Готівка",
  bank: "Банківський",
  savings: "Накопичувальний",
};

/** Найбільша довжина назви рахунку (CHECK `Account_name_check`). */
export const ACCOUNT_NAME_MAX_LENGTH = 100;

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  /** Початковий баланс (A2: поле рахунку, не транзакція); може бути від'ємним (Q9). */
  openingBalance: Kopecks;
  /** Дата початкового балансу, Europe/Kyiv. */
  openingDate: IsoDate;
  sortOrder: number;
  /** Час архівування; `null` — активний рахунок. Архівний не пропонується для нових записів (BR-15). */
  archivedAt: Date | null;
}

/** Рахунок з балансом на дату (PRODUCT §10.2) — обчислюється, не зберігається. */
export interface AccountWithBalance extends Account {
  balance: Kopecks;
}
