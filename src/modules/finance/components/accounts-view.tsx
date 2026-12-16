"use client";

import { Archive, ArchiveRestore, ChevronDown, Plus, Trash2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { cn } from "@/shared/lib/utils";
import { formatUah } from "@/shared/money";
import { describeActionFailure, type ActionFailure, type ActionResult } from "@/shared/result";
import { toastActionFailure } from "@/shared/ui/action-failure-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { FormErrorMessage, toFormError } from "@/shared/ui/form-error-message";
import { PageHeader } from "@/shared/ui/page-header";
import { ResponsiveSheet } from "@/shared/ui/responsive-sheet";

import {
  archiveAccountAction,
  deleteAccountAction,
  restoreAccountAction,
} from "../actions/accounts";
import { ACCOUNT_KIND_LABELS, type Account, type AccountWithBalance } from "../domain/account";
import { AccountForm } from "./account-form";
import { AccountKindIcon } from "./account-kind-icon";
import { FinanceTabs } from "./finance-tabs";

type SheetState = { mode: "closed" } | { mode: "create" } | { mode: "edit"; account: Account };
type Confirm = { kind: "archive" | "delete"; account: Account } | null;

/**
 * Екран «Рахунки» (DESIGN.md §7, roadmap день 10): активні рахунки, порожній стан, архівні —
 * згорнутим блоком. Створення й редагування — у висувній панелі (телефон) / діалозі (desktop);
 * архівування й видалення — з підтвердженням. Список оновлює `revalidatePath` у Server Action.
 */
export function AccountsView({ accounts }: { accounts: readonly AccountWithBalance[] }) {
  const [sheet, setSheet] = useState<SheetState>({ mode: "closed" });
  // Окремий прапорець відкриття: під час анімації закриття вміст панелі ще видно.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [pending, startTransition] = useTransition();
  /** Збій дії з відкритої панелі чи діалогу — показуємо в ній: toast під модальним вікном недоступний. */
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const router = useRouter();

  const active = accounts.filter((account) => account.archivedAt === null);
  const archived = accounts.filter((account) => account.archivedAt !== null);

  const openCreate = () => {
    setSheet({ mode: "create" });
    setSheetOpen(true);
  };
  const openEdit = (account: Account) => {
    setFailure(null);
    setSheet({ mode: "edit", account });
    setSheetOpen(true);
  };
  const closeSheet = () => setSheetOpen(false);

  /** Дія над рахунком без форми: toast з результатом, помилка — пояснення в панелі або toast. */
  const run = (
    action: () => Promise<ActionResult<unknown>>,
    successMessage: string,
    onSuccess?: () => void,
  ) => {
    setFailure(null);
    startTransition(async () => {
      let result: ActionResult<unknown>;
      try {
        result = await action();
      } catch (error) {
        const described = describeActionFailure(error);
        if (confirm || sheetOpen) setFailure(described);
        else toastActionFailure(described);
        return;
      }
      if (result.ok) {
        toast.success(successMessage);
        onSuccess?.();
      } else {
        toast.error(result.error.message);
        // Стан на сервері інший, ніж у списку (зокрема після втраченої відповіді) — оновлюємо.
        router.refresh();
      }
      setConfirm(null);
    });
  };

  const restore = (account: Account) =>
    run(() => restoreAccountAction(account.id), `Рахунок «${account.name}» відновлено`, closeSheet);

  const confirmAction = () => {
    if (!confirm) return;
    const { kind, account } = confirm;
    if (kind === "archive") {
      run(
        () => archiveAccountAction(account.id),
        `Рахунок «${account.name}» архівовано`,
        closeSheet,
      );
    } else {
      run(() => deleteAccountAction(account.id), `Рахунок «${account.name}» видалено`, closeSheet);
    }
  };

  const editing = sheet.mode === "edit" ? sheet.account : undefined;

  return (
    <>
      <PageHeader
        title="Фінанси"
        actions={
          <Button
            type="button"
            onClick={openCreate}
            aria-label="Додати рахунок"
            className="pressable rounded-full px-4 font-extrabold shadow-primary-glow"
          >
            <Plus className="size-5" strokeWidth={2.5} aria-hidden="true" />
            Рахунок
          </Button>
        }
      >
        <FinanceTabs active="/finance/accounts" />
      </PageHeader>

      <div className="mx-auto flex max-w-[1200px] stagger flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {active.length > 0 ? (
          <section aria-labelledby="accounts-active" className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 px-1 text-[13px]/[18px] font-semibold text-muted-foreground">
              <h2 id="accounts-active">Рахунки · {active.length}</h2>
              {/* Поточний баланс на сьогодні (PRODUCT §10.2); початковий — у формі рахунку. */}
              <span>Баланс</span>
            </div>
            <ul className="overflow-hidden rounded-card bg-card text-card-foreground shadow-card dark:border">
              {active.map((account) => (
                <li key={account.id} className="border-b last:border-b-0">
                  <AccountRow account={account} onOpen={() => openEdit(account)} />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <EmptyState
            icon={Wallet}
            title={archived.length > 0 ? "Немає активних рахунків" : "Ще немає рахунків"}
            description="Додайте перший рахунок — готівку, картку чи накопичувальний, — щоб вносити операції."
            action={
              <Button type="button" onClick={openCreate} className="pressable font-extrabold">
                <Plus className="size-5" aria-hidden="true" />
                Додати рахунок
              </Button>
            }
          />
        )}

        {archived.length > 0 ? (
          <details className="group flex flex-col gap-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-[13px]/[18px] font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-4 -rotate-90 transition-transform duration-(--dur-base) group-open:rotate-0"
                aria-hidden="true"
              />
              Архівні · {archived.length}
            </summary>
            <ul className="mt-2 overflow-hidden rounded-card bg-card text-card-foreground shadow-card dark:border">
              {archived.map((account) => (
                <li key={account.id} className="flex items-center border-b pr-3 last:border-b-0">
                  <AccountRow account={account} onOpen={() => openEdit(account)} muted />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => restore(account)}
                    aria-label={`Відновити рахунок «${account.name}»`}
                    // На телефоні лише іконка — кнопка 44 × 44 px (DESIGN.md §4).
                    className="min-w-11 shrink-0 pressable rounded-full font-bold"
                  >
                    <ArchiveRestore className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Відновити</span>
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={editing ? "Рахунок" : "Новий рахунок"}
        description={
          editing?.archivedAt
            ? "Рахунок в архіві: його не пропонують для нових операцій"
            : editing
              ? "Назва, тип і початковий баланс"
              : "Готівка, картка чи накопичувальний"
        }
      >
        {sheet.mode !== "closed" ? (
          <div className="flex flex-col gap-4">
            <AccountForm
              // Новий ключ — нова форма з актуальними значеннями для кожного відкриття.
              key={editing?.id ?? "new"}
              account={editing}
              onSaved={(data) => {
                toast.success(
                  editing ? `Зміни в «${data.name}» збережено` : `Рахунок «${data.name}» створено`,
                );
                closeSheet();
              }}
            />
            {editing ? (
              <>
                {confirm ? null : <FormErrorMessage error={toFormError(failure)} />}
                <div className="grid grid-cols-2 gap-2">
                  {editing.archivedAt ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => restore(editing)}
                      className="pressable font-bold"
                    >
                      <ArchiveRestore className="size-4" aria-hidden="true" />
                      Відновити
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => setConfirm({ kind: "archive", account: editing })}
                      className="pressable font-bold"
                    >
                      <Archive className="size-4" aria-hidden="true" />
                      Архівувати
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setConfirm({ kind: "delete", account: editing })}
                    className="pressable font-bold text-destructive hover:bg-expense-soft hover:text-destructive"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Видалити
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </ResponsiveSheet>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (open || pending) return;
          setConfirm(null);
          setFailure(null);
        }}
      >
        <AlertDialogContent>
          {confirm ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirm.kind === "archive" ? "Архівувати" : "Видалити"} рахунок «
                  {confirm.account.name}»?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirm.kind === "archive"
                    ? "Рахунок зникне з вибору для нових операцій. Історія збережеться, рахунок можна відновити з архіву."
                    : "Рахунок буде видалено назавжди. Це не можна скасувати. Рахунок з операціями видалити не можна — лише архівувати."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <FormErrorMessage error={toFormError(failure)} />
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Скасувати</AlertDialogCancel>
                <AlertDialogAction
                  variant={confirm.kind === "delete" ? "destructive" : "default"}
                  disabled={pending}
                  onClick={(event) => {
                    // Закриваємо діалог лише після відповіді сервера.
                    event.preventDefault();
                    confirmAction();
                  }}
                >
                  {confirm.kind === "archive" ? "Архівувати" : "Видалити"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * Рядок рахунку: іконка типу, назва і тип; справа — баланс на сьогодні (день 13, PRODUCT §10.2).
 * Початковий баланс і його дата — у формі рахунку.
 */
function AccountRow({
  account,
  onOpen,
  muted = false,
}: {
  account: AccountWithBalance;
  onOpen: () => void;
  muted?: boolean;
}) {
  const negative = account.balance < 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${account.name}, ${ACCOUNT_KIND_LABELS[account.kind]}, баланс ${formatUah(account.balance)}${muted ? ", в архіві" : ""}. Змінити`}
      className={cn(
        "flex min-h-16 w-full min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors duration-(--dur-fast) hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
      )}
    >
      {/* Архівні приглушено кольором назви й іконки, а не opacity — підписи лишаються контрастними. */}
      <AccountKindIcon kind={account.kind} className={muted ? "opacity-60" : undefined} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn("truncate text-base/[22px] font-bold", muted && "text-muted-foreground")}
        >
          {account.name}
        </span>
        <span className="truncate text-[13px]/[18px] font-medium text-muted-foreground">
          {ACCOUNT_KIND_LABELS[account.kind]}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-base/[22px] font-extrabold whitespace-nowrap tabular-nums",
          negative && "text-expense",
        )}
      >
        {formatUah(account.balance)}
      </span>
    </button>
  );
}
