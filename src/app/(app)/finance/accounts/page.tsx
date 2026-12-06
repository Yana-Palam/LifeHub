import type { Metadata } from "next";

import { listAccountsWithBalances } from "@/modules/finance";
import { requireUser } from "@/shared/auth";
// UI модуля — напряму з файлу компонента (index.ts модуля лишається без React, див. коментар там).
import { AccountsView } from "@/modules/finance/components/accounts-view";

export const metadata: Metadata = { title: "Рахунки" };

/** Рахунки (roadmap дні 10, 13; FIN-1, FIN-2): усі, включно з архівними, — блоки ділить екран. */
export default async function AccountsPage() {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації
  // (документація Next.js 16, «Layouts and auth checks»). Дані — з сервісу модуля (§4).
  await requireUser();
  // Баланс — на сьогодні за Києвом (roadmap день 13, PRODUCT §10.2, Q11).
  const accounts = await listAccountsWithBalances({ includeArchived: true });
  return <AccountsView accounts={accounts} />;
}
