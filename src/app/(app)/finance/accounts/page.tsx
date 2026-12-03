import type { Metadata } from "next";

import { listAccounts } from "@/modules/finance";
import { requireUser } from "@/shared/auth";
// UI модуля — напряму з файлу компонента (index.ts модуля лишається без React, див. коментар там).
import { AccountsView } from "@/modules/finance/components/accounts-view";

export const metadata: Metadata = { title: "Рахунки" };

/** Рахунки (roadmap день 10, FIN-1, FIN-2): усі, включно з архівними, — блоки ділить екран. */
export default async function AccountsPage() {
  // Сесію перевіряємо біля даних: layout не перерендерюється під час клієнтської навігації
  // (документація Next.js 16, «Layouts and auth checks»). Дані — з сервісу модуля (§4).
  await requireUser();
  const accounts = await listAccounts({ includeArchived: true });
  return <AccountsView accounts={accounts} />;
}
