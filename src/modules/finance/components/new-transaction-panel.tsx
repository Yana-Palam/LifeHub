"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { newRequestId } from "@/shared/lib/request-id";
import { formatUah, type Kopecks } from "@/shared/money";
import {
  ACTION_FAILURE_MESSAGES,
  describeActionFailure,
  withRetryMessage,
  type ActionFailure,
} from "@/shared/result";
import { Button } from "@/shared/ui/button";
import { FailureText } from "@/shared/ui/form-error-message";
import { useOperationSheet } from "@/shared/ui/new-operation-drawer";

import { loadTransactionFormAction } from "../actions/transactions";
import type { IncomeExpenseType, TransactionFormOptions } from "../domain/transaction";
import type { OperationDraft } from "./operation-type-toggle";
import { TransactionForm } from "./transaction-form";
import { TransferForm } from "./transfer-form";

type LoadState =
  | { status: "loading" }
  | { status: "error"; failure: ActionFailure }
  | { status: "ready"; options: TransactionFormOptions };

const LOAD_ERROR_MESSAGE = "Не вдалося завантажити рахунки й категорії.";
const LOAD_FAILURE_MESSAGES = withRetryMessage(ACTION_FAILURE_MESSAGES, LOAD_ERROR_MESSAGE);

/** Знахідний відмінок для повідомлення «Витрату … збережено». */
const SAVED_LABELS: Readonly<Record<IncomeExpenseType, string>> = {
  expense: "Витрату",
  income: "Дохід",
};

/** Попередження про від'ємний баланс рахунку після витрати чи переказу (USER_FLOWS §2). */
function warnNegativeBalance(
  options: TransactionFormOptions,
  accountId: string,
  balance: Kopecks | null,
): void {
  if (balance === null || balance >= 0) return;
  const account = options.accounts.find((item) => item.id === accountId);
  toast.warning(
    `Баланс рахунку${account ? ` «${account.name}»` : ""} від'ємний: ${formatUah(balance)}`,
  );
}

/**
 * Вміст панелі «Нова операція» (roadmap день 15): при кожному відкритті завантажує свіжі варіанти
 * (активні рахунки й категорії, BR-15) і показує форму доходу/витрати. Після збереження —
 * toast і закриття панелі; від'ємний баланс рахунку після витрати — попередження (USER_FLOWS §2).
 *
 * День 19: «Переказ» у сегменті типу показує форму переказу (USER_FLOWS §3). Перемикання зберігає
 * суму, дату, рахунок і опис (`OperationDraft`); ключі ідемпотентності — окремі для форми
 * доходу/витрати і для переказу й живуть, поки відкрита панель: повтор після збою мережі навіть
 * після перемикання типу не створить дубль, а ключ одного виду ніколи не потрапить у інший.
 */
export function NewTransactionPanel() {
  const { close } = useOperationSheet();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Нова спроба завантаження варіантів (кнопка «Спробувати ще раз»).
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<"incomeExpense" | "transfer">("incomeExpense");
  const [draft, setDraft] = useState<OperationDraft | undefined>(undefined);
  const [requestIds] = useState(() => ({
    incomeExpense: newRequestId(),
    transfer: newRequestId(),
  }));

  useEffect(() => {
    // Завантаження при відкритті панелі; стан оновлюється лише після відповіді сервера.
    let cancelled = false;
    loadTransactionFormAction().then(
      (result) => {
        if (cancelled) return;
        setState(
          result.ok
            ? { status: "ready", options: result.data }
            : { status: "error", failure: { kind: "server", message: LOAD_ERROR_MESSAGE } },
        );
      },
      (error: unknown) => {
        const failure = describeActionFailure(error, LOAD_FAILURE_MESSAGES);
        if (!cancelled && failure) setState({ status: "error", failure });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (state.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Завантаження форми…</span>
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

  if (state.status === "error") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p role="alert" className="font-semibold text-destructive">
          <FailureText {...state.failure} />
        </p>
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
      </div>
    );
  }

  const { options } = state;
  if (mode === "transfer") {
    return (
      <TransferForm
        options={options}
        draft={draft}
        clientRequestId={requestIds.transfer}
        onNavigate={close}
        onSwitchType={(next) => {
          setDraft(next);
          setMode("incomeExpense");
        }}
        onSaved={(data) => {
          toast.success(`Переказ ${formatUah(data.amount)} збережено`);
          warnNegativeBalance(options, data.accountId, data.accountBalance);
          close();
        }}
      />
    );
  }
  return (
    <TransactionForm
      options={options}
      draft={draft}
      clientRequestId={requestIds.incomeExpense}
      onNavigate={close}
      onSwitchToTransfer={(next) => {
        setDraft(next);
        setMode("transfer");
      }}
      onSaved={(data) => {
        toast.success(`${SAVED_LABELS[data.type]} ${formatUah(data.amount)} збережено`);
        warnNegativeBalance(options, data.accountId, data.accountBalance);
        close();
      }}
    />
  );
}
