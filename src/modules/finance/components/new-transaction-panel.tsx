"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { formatUah } from "@/shared/money";
import { Button } from "@/shared/ui/button";
import { useOperationSheet } from "@/shared/ui/new-operation-drawer";

import { loadTransactionFormAction } from "../actions/transactions";
import type { IncomeExpenseType, TransactionFormOptions } from "../domain/transaction";
import { TransactionForm } from "./transaction-form";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; options: TransactionFormOptions };

const LOAD_ERROR_MESSAGE = "Не вдалося завантажити рахунки й категорії.";

/** Знахідний відмінок для повідомлення «Витрату … збережено». */
const SAVED_LABELS: Readonly<Record<IncomeExpenseType, string>> = {
  expense: "Витрату",
  income: "Дохід",
};

/**
 * Вміст панелі «Нова операція» (roadmap день 15): при кожному відкритті завантажує свіжі варіанти
 * (активні рахунки й категорії, BR-15) і показує форму доходу/витрати. Після збереження —
 * toast і закриття панелі; від'ємний баланс рахунку після витрати — попередження (USER_FLOWS §2).
 */
export function NewTransactionPanel() {
  const { close } = useOperationSheet();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Нова спроба завантаження — новий ключ (кнопка «Спробувати ще раз»).
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Завантаження при відкритті панелі; стан оновлюється лише після відповіді сервера.
    let cancelled = false;
    loadTransactionFormAction().then(
      (result) => {
        if (cancelled) return;
        setState(result.ok ? { status: "ready", options: result.data } : { status: "error" });
      },
      () => {
        if (!cancelled) setState({ status: "error" });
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
          {LOAD_ERROR_MESSAGE}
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
  return (
    <TransactionForm
      options={options}
      onNavigate={close}
      onSaved={(data) => {
        toast.success(`${SAVED_LABELS[data.type]} ${formatUah(data.amount)} збережено`);
        if (data.accountBalance !== null && data.accountBalance < 0) {
          const account = options.accounts.find((item) => item.id === data.accountId);
          toast.warning(
            `Баланс рахунку${account ? ` «${account.name}»` : ""} від'ємний: ${formatUah(data.accountBalance)}`,
          );
        }
        close();
      }}
    />
  );
}
