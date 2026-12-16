"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { formatDate } from "@/shared/dates";
import { formatUah, type Kopecks } from "@/shared/money";
import {
  ACTION_FAILURE_MESSAGES,
  describeActionFailure,
  withRetryMessage,
  type ActionFailure,
  type ActionFailureMessages,
  type ActionResult,
} from "@/shared/result";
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
import { FailureText, FormErrorMessage, toFormError } from "@/shared/ui/form-error-message";

import {
  deleteTransactionAction,
  loadTransactionEditAction,
  type TransactionDeleteData,
} from "../actions/transactions";
import type {
  IncomeExpenseEditData,
  TransactionAccountOption,
  TransactionEditData,
  TransactionFormOptions,
  TransactionType,
  TransferEditData,
} from "../domain/transaction";
import { TransactionForm } from "./transaction-form";
import { TransferForm } from "./transfer-form";

type LoadState =
  | { status: "loading" }
  /** Збій мережі чи сервера — можна спробувати ще раз. */
  | { status: "error"; failure: ActionFailure }
  /** Операції немає або її не можна редагувати — повідомлення сервера, без повтору. */
  | { status: "unavailable"; message: string }
  | { status: "ready"; data: TransactionEditData };

const LOAD_ERROR_MESSAGE = "Не вдалося завантажити операцію.";
const LOAD_FAILURE_MESSAGES = withRetryMessage(ACTION_FAILURE_MESSAGES, LOAD_ERROR_MESSAGE);
const DELETE_FAILURE_MESSAGES: ActionFailureMessages = {
  ...ACTION_FAILURE_MESSAGES,
  server: "Не вдалося видалити операцію, дані не змінено. Спробуйте ще раз.",
  // Повтор безпечний: якщо операцію вже видалено, буде «Операцію вже видалено».
  no_response: "Не вдалося отримати відповідь сервера. Натисніть «Видалити» ще раз.",
};

/** Знахідний відмінок для повідомлень і діалогу: «Видалити витрату …?», «Переказ … видалено». */
const ACCUSATIVE: Readonly<Record<TransactionType, { lower: string; upper: string }>> = {
  expense: { lower: "витрату", upper: "Витрату" },
  income: { lower: "дохід", upper: "Дохід" },
  transfer: { lower: "переказ", upper: "Переказ" },
};

function isTransferEditData(data: TransactionEditData): data is TransferEditData {
  return data.transaction.type === "transfer";
}

/** Назва рахунку — серед активних варіантів або поточний архівний. */
function accountName(
  options: TransactionFormOptions,
  id: string,
  archived: TransactionAccountOption | null,
): string {
  const account = options.accounts.find((item) => item.id === id) ?? archived;
  return account?.name ?? "рахунок";
}

/**
 * Опис операції для діалогу видалення (DESIGN.md §6: що видаляється й наслідки): назва, рахунок
 * (для переказу — «Звідки → Куди») і рахунки, баланс яких зміниться.
 */
function describeTransaction(data: TransactionEditData) {
  if (isTransferEditData(data)) {
    const { transaction, options } = data;
    const from = accountName(options, transaction.accountId, data.archivedFromAccount);
    const to = accountName(options, transaction.toAccountId, data.archivedToAccount);
    return {
      title: transaction.description ?? "Переказ",
      accounts: `${from} → ${to}`,
      consequence: `Баланси рахунків «${from}» і «${to}» зміняться.`,
    };
  }
  const { transaction, options, archivedAccount, archivedCategory }: IncomeExpenseEditData = data;
  const name = accountName(options, transaction.accountId, archivedAccount);
  const category =
    options.categories[transaction.type].find((item) => item.id === transaction.categoryId) ??
    archivedCategory;
  return {
    title: transaction.description ?? category?.name ?? "Без категорії",
    accounts: name,
    consequence: `Баланс рахунку «${name}» зміниться.`,
  };
}

/**
 * Вміст панелі «Редагування операції» (roadmap дні 17, 19, USER_FLOWS §4): при кожному відкритті
 * завантажує операцію й свіжі варіанти, показує форму в режимі редагування і кнопку «Видалити» з
 * діалогом підтвердження (DESIGN.md §6: що видаляється й наслідки). Після збереження чи
 * видалення — toast і `onDone` (закрити панель); список і баланси оновлює `revalidatePath`.
 */
export function EditTransactionPanel({
  transactionId,
  onDone,
}: {
  transactionId: string;
  onDone: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, startDelete] = useTransition();
  /** Збій видалення — у діалозі підтвердження: toast під модальним вікном недоступний. */
  const [deleteFailure, setDeleteFailure] = useState<ActionFailure | null>(null);
  /** Форма зберігає зміни — «Видалити» вимкнено, щоб збереження й видалення не перетнулись. */
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    loadTransactionEditAction(transactionId).then(
      (result) => {
        if (cancelled) return;
        if (result.ok) setState({ status: "ready", data: result.data });
        else if (result.error.code === "not_found" || result.error.code === "conflict") {
          setState({ status: "unavailable", message: result.error.message });
          // Операцію видалено деінде: оновлюємо історію, щоб зниклий рядок не лишався в списку.
          if (result.error.code === "not_found") router.refresh();
        } else {
          setState({ status: "error", failure: { kind: "server", message: LOAD_ERROR_MESSAGE } });
        }
      },
      (error: unknown) => {
        const failure = describeActionFailure(error, LOAD_FAILURE_MESSAGES);
        if (!cancelled && failure) setState({ status: "error", failure });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [transactionId, attempt, router]);

  if (state.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Завантаження операції…</span>
        <div className="h-12 animate-pulse rounded-[14px] bg-muted" />
        <div className="h-16 animate-pulse rounded-lg bg-muted" />
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="h-16 animate-pulse rounded-[14px] bg-muted" />
          ))}
        </div>
        <div className="h-11 animate-pulse rounded-full bg-muted" />
        <div className="h-[52px] animate-pulse rounded-[14px] bg-muted" />
      </div>
    );
  }

  if (state.status === "error" || state.status === "unavailable") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p role="alert" className="font-semibold text-destructive">
          {state.status === "error" ? <FailureText {...state.failure} /> : state.message}
        </p>
        {state.status === "error" ? (
          <Button
            type="button"
            variant="secondary"
            className="pressable font-bold"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            Спробувати ще раз
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            className="pressable font-bold"
            onClick={onDone}
          >
            Закрити
          </Button>
        )}
      </div>
    );
  }

  const { data } = state;
  const { transaction } = data;
  const { title, accounts, consequence } = describeTransaction(data);
  const typeLabel = ACCUSATIVE[transaction.type];

  const confirmDelete = () => {
    setDeleteFailure(null);
    startDelete(async () => {
      let result: ActionResult<TransactionDeleteData>;
      try {
        result = await deleteTransactionAction(transaction.id);
      } catch (error) {
        setDeleteFailure(describeActionFailure(error, DELETE_FAILURE_MESSAGES));
        return;
      }
      setConfirmOpen(false);
      if (result.ok) {
        toast.success(`${typeLabel.upper} ${formatUah(result.data.amount)} видалено`);
      } else if (result.error.code === "not_found") {
        toast.info("Операцію вже видалено");
      } else {
        toast.error(result.error.message);
        return;
      }
      onDone();
    });
  };

  const onNotFound = () => {
    // Операцію видалено в іншій вкладці (USER_FLOWS §4); дія вже оновила сторінки.
    toast.info("Операцію вже видалено");
    onDone();
  };
  /** Після збереження — toast і попередження про від'ємний баланс рахунку (витрата, «звідки»). */
  const onSaved = (
    saved: { accountId: string; accountBalance: Kopecks | null },
    archived: TransactionAccountOption | null,
  ) => {
    toast.success("Зміни збережено");
    if (saved.accountBalance !== null && saved.accountBalance < 0) {
      const name =
        data.options.accounts.find((item) => item.id === saved.accountId)?.name ??
        (archived?.id === saved.accountId ? archived.name : null);
      toast.warning(
        `Баланс рахунку${name ? ` «${name}»` : ""} від'ємний: ${formatUah(saved.accountBalance)}`,
      );
    }
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      {isTransferEditData(data) ? (
        <TransferForm
          options={data.options}
          edit={data}
          onNavigate={onDone}
          onSubmittingChange={setSaving}
          onNotFound={onNotFound}
          onSaved={(saved) => onSaved(saved, data.archivedFromAccount)}
        />
      ) : (
        <TransactionForm
          options={data.options}
          edit={data}
          onNavigate={onDone}
          onSubmittingChange={setSaving}
          onNotFound={onNotFound}
          onSaved={(saved) => onSaved(saved, data.archivedAccount)}
        />
      )}
      <Button
        type="button"
        variant="ghost"
        disabled={deleting || saving}
        onClick={() => setConfirmOpen(true)}
        className="pressable font-bold text-destructive hover:bg-expense-soft hover:text-destructive"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Видалити
      </Button>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          setConfirmOpen(open);
          setDeleteFailure(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Видалити {typeLabel.lower} {formatUah(transaction.amount)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {title} · {accounts} · {formatDate(transaction.date)}. {consequence} Відновити
              операцію не можна.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormErrorMessage error={toFormError(deleteFailure)} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Скасувати</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                // Закриваємо діалог лише після відповіді сервера.
                event.preventDefault();
                confirmDelete();
              }}
            >
              {deleting ? "Видаляємо…" : "Видалити"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
