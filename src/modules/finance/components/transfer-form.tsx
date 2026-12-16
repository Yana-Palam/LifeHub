"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";

import { todayInKyiv } from "@/shared/dates";
import { newRequestId } from "@/shared/lib/request-id";
import { cn } from "@/shared/lib/utils";
import { kopecksToMoneyInput } from "@/shared/money";
import { describeActionFailure, FORM_ERROR_KEY, type ActionResult } from "@/shared/result";
import { Button } from "@/shared/ui/button";
import { FormErrorMessage } from "@/shared/ui/form-error-message";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { MoneyInput } from "@/shared/ui/money-input";

import {
  createTransferAction,
  updateTransferAction,
  type TransferActionData,
} from "../actions/transactions";
import {
  isSameAccountTransfer,
  selectTransferFromAccount,
  TRANSACTION_DESCRIPTION_MAX_LENGTH,
  type IncomeExpenseType,
  type TransactionAccountOption,
  type TransactionFormOptions,
  type TransferEditData,
} from "../domain/transaction";
import {
  transferCreateSchema,
  type TransferCreateFormValues,
  type TransferCreateInput,
} from "../schemas/transaction";
import { OperationTypeToggle, type OperationDraft } from "./operation-type-toggle";
import {
  ArchivedChip,
  TRANSACTION_CREATE_FAILURE_MESSAGES,
  TRANSACTION_UPDATE_FAILURE_MESSAGES,
} from "./transaction-form";

const FIELDS = ["amount", "date", "accountId", "toAccountId", "description"] as const;
type FieldName = (typeof FIELDS)[number];

function isField(key: string): key is FieldName {
  return (FIELDS as readonly string[]).includes(key);
}

/** Що потрібно формі в режимі редагування (день 19): переказ і поточні архівні рахунки. */
export type TransferFormEdit = Pick<
  TransferEditData,
  "transaction" | "archivedFromAccount" | "archivedToAccount"
>;

const CHIP_CLASS =
  "flex h-11 max-w-full pressable items-center rounded-full border px-3.5 text-[13px] font-bold transition-[background-color,border-color,color,opacity] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Форма переказу між власними рахунками (FIN-4, USER_FLOWS §3, roadmap день 19; DESIGN.md §7):
 * сегмент типу, велика сума (колір `--transfer`), чипи рахунків «Звідки» і «Куди», дата й опис.
 * Рахунок, вибраний у «Звідки», у «Куди» неактивний (BR-14): переказ на той самий рахунок не
 * обрати, а сервер усе одно його відхиляє. Лише активні рахунки (BR-15); у редагуванні поточний
 * архівний рахунок показано окремим чипом у його ролі (PRODUCT Q17).
 *
 * Нова операція: `clientRequestId` зберігає панель — окремий від форми доходу/витрати (повтор
 * ключа повертає запис будь-якого типу, день 18), тож перемикання типу не губить ключ і не
 * створює дубля. «Витрата» чи «Дохід» у сегменті викликає `onSwitchType` з уже введеним.
 */
export function TransferForm({
  options,
  edit,
  draft,
  clientRequestId: givenRequestId,
  onSwitchType,
  onSaved,
  onNotFound,
  onSubmittingChange,
  onNavigate,
}: {
  options: TransactionFormOptions;
  /** Режим редагування наявного переказу; без нього — новий переказ. */
  edit?: TransferFormEdit;
  /** Нова операція: введене раніше у формі доходу/витрати. */
  draft?: OperationDraft;
  /** Нова операція: ключ ідемпотентності, який зберігає панель. */
  clientRequestId?: string;
  /** Нова операція: вибрано «Витрата» чи «Дохід» — панель показує форму доходу/витрати. */
  onSwitchType?: (draft: OperationDraft) => void;
  onSaved: (data: TransferActionData) => void;
  /** Редагування: переказу вже немає (видалено в іншій вкладці). */
  onNotFound?: () => void;
  /** Стан надсилання — щоб панель вимикала «Видалити», поки зберігаються зміни. */
  onSubmittingChange?: (submitting: boolean) => void;
  /** Перехід за посиланням з форми (додати рахунок) — закрити панель. */
  onNavigate: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [ownRequestId] = useState(() => newRequestId());
  const clientRequestId = givenRequestId ?? ownRequestId;
  const isActive = (id: string | undefined) =>
    id !== undefined && options.accounts.some((account) => account.id === id);
  const form = useForm<TransferCreateFormValues, unknown, TransferCreateInput>({
    resolver: zodResolver(transferCreateSchema),
    // У редагуванні схема та сама: `clientRequestId` сервер для зміни не приймає
    // (`transferUpdateSchema`).
    defaultValues: edit
      ? {
          amount: kopecksToMoneyInput(edit.transaction.amount),
          date: edit.transaction.date,
          accountId: edit.transaction.accountId,
          toAccountId: edit.transaction.toAccountId,
          description: edit.transaction.description ?? "",
          clientRequestId,
        }
      : {
          amount: draft?.amount ?? "",
          date: draft?.date ?? todayInKyiv(),
          accountId: isActive(draft?.accountId)
            ? (draft?.accountId ?? "")
            : (options.defaultAccountId ?? ""),
          // «Куди» користувач обирає сам — щоб не зберегти випадковий напрямок.
          toAccountId: "",
          description: draft?.description ?? "",
          clientRequestId,
        },
    mode: "onTouched",
  });
  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    clearErrors,
    formState: { errors, isSubmitting },
  } = form;
  const fromAccountId = useWatch({ control, name: "accountId" });

  useEffect(() => {
    onSubmittingChange?.(isSubmitting || saved);
  }, [isSubmitting, saved, onSubmittingChange]);

  const onSubmit = handleSubmit(async () => {
    const values = getValues();
    let result: ActionResult<TransferActionData>;
    try {
      result = edit
        ? await updateTransferAction(edit.transaction.id, values)
        : await createTransferAction(values);
    } catch (error) {
      const failure = describeActionFailure(
        error,
        edit ? TRANSACTION_UPDATE_FAILURE_MESSAGES : TRANSACTION_CREATE_FAILURE_MESSAGES,
      );
      if (failure) setError("root", { type: failure.kind, message: failure.message });
      return;
    }
    if (result.ok) {
      setSaved(true);
      onSaved(result.data);
      return;
    }
    if (edit && onNotFound && result.error.code === "not_found") {
      onNotFound();
      return;
    }
    const { fieldErrors, message } = result.error;
    let shownOnField = false;
    for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
      const first = messages[0];
      if (!first) continue;
      if (isField(key)) {
        setError(
          key as FieldPath<TransferCreateFormValues>,
          { message: first },
          { shouldFocus: true },
        );
        shownOnField = true;
      } else if (key === FORM_ERROR_KEY || key === "clientRequestId") {
        setError("root", { message: first });
        shownOnField = true;
      }
    }
    if (!shownOnField) setError("root", { message });
  });

  const fieldError = (name: FieldName) => errors[name]?.message;
  const describedBy = (name: FieldName) =>
    fieldError(name) ? `transfer-${name}-error` : undefined;

  const archivedFrom = edit?.archivedFromAccount ?? null;
  const archivedTo = edit?.archivedToAccount ?? null;
  const accountCount = options.accounts.length + (archivedFrom ? 1 : 0) + (archivedTo ? 1 : 0);

  const switchType = (type: IncomeExpenseType) => {
    const current = getValues();
    onSwitchType?.({
      type,
      amount: current.amount,
      date: current.date,
      accountId: current.accountId,
      description: current.description ?? "",
    });
  };

  const typeToggle = (
    <OperationTypeToggle
      value="transfer"
      disabled={Boolean(edit)}
      hintId="transfer-type-hint"
      onChange={(value) => {
        if (value !== "transfer") switchType(value);
      }}
    />
  );

  if (accountCount < 2) {
    return (
      <div className="flex flex-col gap-4">
        {typeToggle}
        <div className="flex flex-col items-center gap-3 rounded-card bg-card px-5 py-8 text-center text-card-foreground shadow-card dark:border">
          <p className="text-base/[22px] font-bold">Для переказу потрібні два рахунки</p>
          <p className="text-muted-foreground">
            Переказ переносить гроші з одного вашого рахунку на інший — наприклад, з картки в
            готівку.
          </p>
          <Button asChild className="pressable font-extrabold">
            <Link href="/finance/accounts" onClick={onNavigate}>
              До рахунків
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {typeToggle}

      <div className="flex flex-col items-center gap-1">
        <Label
          htmlFor="transfer-amount"
          className="text-[13px] font-semibold text-muted-foreground"
        >
          Сума
        </Label>
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <MoneyInput
              id="transfer-amount"
              ref={field.ref}
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              size="lg"
              placeholder="0,00"
              // Колір переказу (макет AddExpense); тип видно й у сегменті — колір не єдиний сигнал.
              className="[&_[data-slot=money-input-field]]:text-transfer [&_[data-slot=money-input-field]]:placeholder:text-muted-foreground"
              aria-invalid={fieldError("amount") ? true : undefined}
              aria-describedby={describedBy("amount")}
            />
          )}
        />
        <FieldError name="amount" message={fieldError("amount")} />
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={describedBy("accountId")}>
        <legend className="mb-2 text-[13px]/[18px] font-bold text-muted-foreground">Звідки</legend>
        <Controller
          control={control}
          name="accountId"
          render={({ field }) => (
            <AccountChips
              label="Рахунки «Звідки»"
              accounts={options.accounts}
              archived={archivedFrom}
              value={field.value}
              onBlur={field.onBlur}
              onSelect={(id) => {
                const next = selectTransferFromAccount(
                  { toAccountId: getValues("toAccountId") },
                  id,
                );
                field.onChange(next.accountId);
                if (next.toAccountId !== getValues("toAccountId")) {
                  setValue("toAccountId", next.toAccountId, { shouldValidate: false });
                  clearErrors("toAccountId");
                }
              }}
            />
          )}
        />
        <FieldError name="accountId" message={fieldError("accountId")} />
      </fieldset>

      <fieldset
        className="flex min-w-0 flex-col gap-2"
        aria-describedby={describedBy("toAccountId")}
      >
        <legend className="mb-2 text-[13px]/[18px] font-bold text-muted-foreground">Куди</legend>
        <Controller
          control={control}
          name="toAccountId"
          render={({ field }) => (
            <AccountChips
              label="Рахунки «Куди»"
              accounts={options.accounts}
              archived={archivedTo}
              value={field.value}
              onBlur={field.onBlur}
              // Рахунок «звідки» не обрати як «куди» (BR-14).
              disabledId={fromAccountId}
              disabledHint="рахунок «Звідки»"
              invalid={Boolean(fieldError("toAccountId"))}
              onSelect={(id) => field.onChange(id)}
            />
          )}
        />
        <FieldError name="toAccountId" message={fieldError("toAccountId")} />
      </fieldset>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="transfer-date" className="text-[13px] font-bold text-muted-foreground">
            Дата
          </Label>
          <Input
            id="transfer-date"
            type="date"
            aria-invalid={fieldError("date") ? true : undefined}
            aria-describedby={describedBy("date")}
            {...register("date")}
          />
          <FieldError name="date" message={fieldError("date")} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label
            htmlFor="transfer-description"
            className="text-[13px] font-bold text-muted-foreground"
          >
            Опис
          </Label>
          <Input
            id="transfer-description"
            autoComplete="off"
            placeholder="Необовʼязково"
            maxLength={TRANSACTION_DESCRIPTION_MAX_LENGTH}
            aria-invalid={fieldError("description") ? true : undefined}
            aria-describedby={describedBy("description")}
            {...register("description")}
          />
          <FieldError name="description" message={fieldError("description")} />
        </div>
      </div>

      <FormErrorMessage error={errors.root} />

      <Button
        type="submit"
        disabled={isSubmitting || saved}
        className="h-[52px] w-full pressable rounded-[14px] text-base font-extrabold"
      >
        {isSubmitting || saved ? "Зберігаємо…" : edit ? "Зберегти зміни" : "Зберегти переказ"}
      </Button>
    </form>
  );
}

/**
 * Чипи-«таблетки» рахунків (вибраний — `--foreground` на `--background`, як у формі доходу/витрати).
 * `disabledId` — рахунок, який тут обрати не можна (вибраний у «Звідки»): неактивний, з поясненням
 * для скрінрідера. `archived` — поточний архівний рахунок переказу в цій ролі (PRODUCT Q17).
 */
function AccountChips({
  label,
  accounts,
  archived,
  value,
  onSelect,
  onBlur,
  disabledId,
  disabledHint,
  invalid = false,
}: {
  label: string;
  accounts: readonly TransactionAccountOption[];
  archived: TransactionAccountOption | null;
  value: string;
  onSelect: (id: string) => void;
  onBlur: () => void;
  disabledId?: string;
  disabledHint?: string;
  invalid?: boolean;
}) {
  const isDisabled = (id: string) =>
    disabledId !== undefined && disabledId !== "" && isSameAccountTransfer(id, disabledId);
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {archived ? (
        <ArchivedChip
          label={archived.name}
          selected={value === archived.id}
          onSelect={() => onSelect(archived.id)}
        />
      ) : null}
      {accounts.map((account) => {
        const selected = value === account.id;
        const disabled = isDisabled(account.id);
        return (
          <button
            key={account.id}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onSelect(account.id)}
            onBlur={onBlur}
            className={cn(
              CHIP_CLASS,
              selected
                ? "border-foreground bg-foreground text-background"
                : "bg-card hover:bg-accent",
              disabled && "border-dashed opacity-50 hover:bg-card",
              invalid && !selected && !disabled && "border-destructive",
            )}
          >
            <span className="truncate">{account.name}</span>
            {disabled && disabledHint ? <span className="sr-only"> — {disabledHint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function FieldError({ name, message }: { name: FieldName; message?: string }) {
  if (!message) return null;
  return (
    <p
      id={`transfer-${name}-error`}
      aria-live="polite"
      className="text-[13px]/[18px] font-semibold text-destructive"
    >
      {message}
    </p>
  );
}
