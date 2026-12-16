"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";

import { newRequestId } from "@/shared/lib/request-id";
import { cn } from "@/shared/lib/utils";
import { todayInKyiv } from "@/shared/dates";
import { kopecksToMoneyInput } from "@/shared/money";
import {
  describeActionFailure,
  FORM_ERROR_KEY,
  FORM_FAILURE_MESSAGES,
  withRetryMessage,
  type ActionResult,
} from "@/shared/result";
import { Button } from "@/shared/ui/button";
import { FormErrorMessage } from "@/shared/ui/form-error-message";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { MoneyInput } from "@/shared/ui/money-input";

import {
  createTransactionAction,
  updateTransactionAction,
  type TransactionActionData,
} from "../actions/transactions";
import { groupCategoryOptions, type CategoryOption } from "../domain/category";
import {
  TRANSACTION_DESCRIPTION_MAX_LENGTH,
  type IncomeExpenseEditData,
  type IncomeExpenseType,
  type TransactionFormOptions,
} from "../domain/transaction";
import {
  transactionCreateSchema,
  type TransactionCreateFormValues,
  type TransactionCreateInput,
} from "../schemas/transaction";
import { categoryDotClass } from "./category-color";
import { OperationTypeToggle, type OperationDraft } from "./operation-type-toggle";

const FIELDS = ["type", "amount", "date", "accountId", "categoryId", "description"] as const;
type FieldName = (typeof FIELDS)[number];

function isField(key: string): key is FieldName {
  return (FIELDS as readonly string[]).includes(key);
}

/**
 * Збій мережі чи сервера: операцію могло бути збережено, але відповіді немає. Підказуємо повторити
 * в цій самій формі — той самий `clientRequestId` не створить дубль (нове відкриття — новий ключ).
 */
export const TRANSACTION_CREATE_FAILURE_MESSAGES = withRetryMessage(
  FORM_FAILURE_MESSAGES,
  "Не вдалося отримати відповідь сервера. Натисніть «Зберегти» ще раз — операцію не буде задубльовано.",
);

/** Збій мережі під час зміни: повторне збереження тих самих значень безпечне. */
export const TRANSACTION_UPDATE_FAILURE_MESSAGES = withRetryMessage(
  FORM_FAILURE_MESSAGES,
  "Не вдалося отримати відповідь сервера. Натисніть «Зберегти зміни» ще раз.",
);

/** Що потрібно формі в режимі редагування (день 17): операція й поточні архівні елементи. */
export type TransactionFormEdit = Pick<
  IncomeExpenseEditData,
  "transaction" | "archivedAccount" | "archivedCategory"
>;

const SAVE_LABELS: Readonly<Record<IncomeExpenseType, string>> = {
  expense: "Зберегти витрату",
  income: "Зберегти дохід",
};

/** Групи категорій типу операції (батько + підкатегорії) у порядку варіантів сервісу. */
function categoryGroups(options: TransactionFormOptions, type: IncomeExpenseType) {
  return groupCategoryOptions(options.categories[type]);
}

/** Батьківська категорія вибраного значення (сама категорія, якщо вона верхнього рівня). */
function selectedParentId(
  options: readonly CategoryOption[],
  categoryId: string | undefined,
): string | null {
  const selected = options.find((option) => option.id === categoryId);
  if (!selected) return null;
  return selected.parentId ?? selected.id;
}

/**
 * Форма доходу або витрати (FIN-3, DESIGN.md §6–§7, макет AddExpense): тип, велика сума, чипи
 * категорій (підкатегорії — другим рядком під вибраною), чипи рахунку, дата й опис. Та сама
 * Zod-схема, що й у Server Action. `clientRequestId` створюється при відкритті форми й не
 * змінюється між повторами — повторне надсилання (зокрема після збою мережі) не створить дубль.
 *
 * З `edit` (день 17, USER_FLOWS §4) — зміна наявної операції: поля заповнені, тип показано, але
 * не змінюється; поточні архівні рахунок чи категорію показано окремим чипом «в архіві» — їх
 * можна лишити, але інший архівний елемент обрати не можна (PRODUCT Q17).
 *
 * Нова операція (день 19): «Переказ» у сегменті типу викликає `onSwitchToTransfer` з уже
 * введеним — панель показує форму переказу; `draft` і `clientRequestId` панель передає назад при
 * поверненні, щоб введене й ключ не губились між перемиканнями.
 */
export function TransactionForm({
  options,
  edit,
  draft,
  clientRequestId: givenRequestId,
  onSwitchToTransfer,
  onSaved,
  onNotFound,
  onSubmittingChange,
  onNavigate,
}: {
  options: TransactionFormOptions;
  /** Режим редагування наявної операції; без нього — нова операція. */
  edit?: TransactionFormEdit;
  /** Нова операція: введене раніше у формі переказу (день 19). */
  draft?: OperationDraft;
  /** Нова операція: ключ ідемпотентності, який зберігає панель; без нього — свій на відкриття. */
  clientRequestId?: string;
  /** Нова операція: вибрано «Переказ» — панель показує форму переказу (день 19). */
  onSwitchToTransfer?: (draft: OperationDraft) => void;
  onSaved: (data: TransactionActionData) => void;
  /** Редагування: операції вже немає (видалено в іншій вкладці) — замість помилки у формі. */
  onNotFound?: () => void;
  /** Стан надсилання — щоб панель вимикала «Видалити», поки зберігаються зміни. */
  onSubmittingChange?: (submitting: boolean) => void;
  /** Перехід за посиланням з форми (додати рахунок чи категорію) — закрити панель. */
  onNavigate: () => void;
}) {
  // Після успіху кнопка лишається вимкненою, поки панель закривається: повторний тап не дасть
  // другого повідомлення (дубля й так не буде — той самий ключ).
  const [saved, setSaved] = useState(false);
  // Ключ ідемпотентності — один на відкриття форми (TECHNICAL_PLAN §5).
  const [ownRequestId] = useState(() => newRequestId());
  const clientRequestId = givenRequestId ?? ownRequestId;
  const form = useForm<TransactionCreateFormValues, unknown, TransactionCreateInput>({
    resolver: zodResolver(transactionCreateSchema),
    // У редагуванні схема та сама: поля перевіряються однаково, а `type` і `clientRequestId`
    // сервер для зміни не приймає (`transactionUpdateSchema`).
    defaultValues: edit
      ? {
          type: edit.transaction.type,
          amount: kopecksToMoneyInput(edit.transaction.amount),
          date: edit.transaction.date,
          accountId: edit.transaction.accountId,
          categoryId: edit.transaction.categoryId,
          description: edit.transaction.description ?? "",
          clientRequestId,
        }
      : {
          type: draft?.type ?? "expense",
          amount: draft?.amount ?? "",
          date: draft?.date ?? todayInKyiv(),
          // Рахунок із чернетки — лише якщо він серед активних варіантів (BR-15).
          accountId:
            draft && options.accounts.some((account) => account.id === draft.accountId)
              ? draft.accountId
              : (options.defaultAccountId ?? ""),
          categoryId: "",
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
    formState: { errors, isSubmitting },
  } = form;
  const type = useWatch({ control, name: "type" }) as IncomeExpenseType;
  const categoryId = useWatch({ control, name: "categoryId" });

  useEffect(() => {
    onSubmittingChange?.(isSubmitting || saved);
  }, [isSubmitting, saved, onSubmittingChange]);

  const onSubmit = handleSubmit(async () => {
    // Серверу — сирі значення полів: він розбирає їх тією ж схемою сам.
    const values = getValues();
    let result: ActionResult<TransactionActionData>;
    try {
      result = edit
        ? await updateTransactionAction(edit.transaction.id, values)
        : await createTransactionAction(values);
    } catch (error) {
      // Ключ лишається тим самим: якщо операцію все ж збережено, повтор її не задублює.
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
          key as FieldPath<TransactionCreateFormValues>,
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
    fieldError(name) ? `transaction-${name}-error` : undefined;

  if (options.accounts.length === 0 && !edit?.archivedAccount) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-card bg-card px-5 py-8 text-center text-card-foreground shadow-card dark:border">
        <p className="text-base/[22px] font-bold">Спершу додайте рахунок</p>
        <p className="text-muted-foreground">
          Операція завжди належить рахунку — готівці, картці чи накопичувальному.
        </p>
        <Button asChild className="pressable font-extrabold">
          <Link href="/finance/accounts" onClick={onNavigate}>
            До рахунків
          </Link>
        </Button>
      </div>
    );
  }

  const categoryOptions = options.categories[type];
  const groups = categoryGroups(options, type);
  const parentId = selectedParentId(categoryOptions, categoryId);
  const children = groups.find((group) => group.parent.id === parentId)?.children ?? [];
  const archivedCategory = edit?.archivedCategory ?? null;
  const archivedAccount = edit?.archivedAccount ?? null;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <OperationTypeToggle
            value={field.value}
            // Тип наявної операції не змінюється (USER_FLOWS §4): лише видалити й створити нову.
            disabled={Boolean(edit)}
            hintId="transaction-type-hint"
            onChange={(value) => {
              if (value === "transfer") {
                const current = getValues();
                onSwitchToTransfer?.({
                  type: current.type,
                  amount: current.amount,
                  date: current.date,
                  accountId: current.accountId,
                  description: current.description ?? "",
                });
                return;
              }
              // Категорія іншого типу — скидається (BR-13).
              field.onChange(value);
              setValue("categoryId", "", { shouldValidate: false });
            }}
          />
        )}
      />

      <div className="flex flex-col items-center gap-1">
        <Label
          htmlFor="transaction-amount"
          className="text-[13px] font-semibold text-muted-foreground"
        >
          Сума
        </Label>
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <MoneyInput
              id="transaction-amount"
              ref={field.ref}
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              size="lg"
              placeholder="0,00"
              // Колір суми — за типом, але знак і підпис типу теж є: колір не єдиний сигнал.
              className={cn(
                "[&_[data-slot=money-input-field]]:placeholder:text-muted-foreground",
                type === "expense"
                  ? "[&_[data-slot=money-input-field]]:text-expense"
                  : "[&_[data-slot=money-input-field]]:text-income",
              )}
              aria-invalid={fieldError("amount") ? true : undefined}
              aria-describedby={describedBy("amount")}
            />
          )}
        />
        <FieldError name="amount" message={fieldError("amount")} />
      </div>

      <fieldset
        className="flex min-w-0 flex-col gap-2"
        aria-describedby={describedBy("categoryId")}
      >
        <legend className="mb-2 text-[13px]/[18px] font-bold text-muted-foreground">
          Категорія
        </legend>
        {archivedCategory ? (
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <ArchivedChip
                label={
                  archivedCategory.parentName
                    ? `${archivedCategory.parentName} › ${archivedCategory.name}`
                    : archivedCategory.name
                }
                selected={field.value === archivedCategory.id}
                onSelect={() => field.onChange(archivedCategory.id)}
              />
            )}
          />
        ) : null}
        {groups.length === 0 ? (
          // У редагуванні з поточною архівною категорією чип уже є — підказку не показуємо.
          archivedCategory ? null : (
            <p className="rounded-xl bg-muted px-3 py-3 text-[13px]/[18px] font-medium text-muted-foreground">
              Немає категорій {type === "income" ? "доходів" : "витрат"}.{" "}
              <Link
                href={type === "income" ? "/finance/categories?kind=income" : "/finance/categories"}
                onClick={onNavigate}
                className="font-bold text-primary underline-offset-2 hover:underline"
              >
                Додати категорію
              </Link>
            </p>
          )
        ) : (
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <>
                <div className="grid grid-cols-4 gap-2" role="group" aria-label="Категорії">
                  {groups.map(({ parent }) => {
                    const selected = parentId === parent.id;
                    return (
                      <button
                        key={parent.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => field.onChange(parent.id)}
                        onBlur={field.onBlur}
                        className={cn(
                          "flex min-h-16 min-w-0 pressable flex-col items-center justify-center gap-1.5 rounded-[14px] border px-0.5 py-2 text-[11px]/[14px] font-bold transition-[background-color,border-color,color] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:text-xs/4",
                          selected
                            ? "border-primary bg-secondary text-secondary-foreground"
                            : "bg-card hover:bg-accent",
                          fieldError("categoryId") && !selected && "border-destructive",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-3 shrink-0 rounded-full",
                            categoryDotClass(parent.id),
                          )}
                        />
                        <span className="line-clamp-3 max-w-full text-center break-words hyphens-auto">
                          {parent.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {children.length > 0 && parentId ? (
                  <div
                    role="group"
                    aria-label={`Підкатегорії «${groups.find((group) => group.parent.id === parentId)?.parent.name ?? ""}»`}
                    className="flex flex-wrap gap-2 pt-1"
                  >
                    {children.map((child) => {
                      const selected = field.value === child.id;
                      return (
                        <button
                          key={child.id}
                          type="button"
                          aria-pressed={selected}
                          // Повторний тап по вибраній підкатегорії повертає до батьківської.
                          onClick={() => field.onChange(selected ? parentId : child.id)}
                          className={cn(
                            "flex h-11 max-w-full pressable items-center rounded-full border px-3.5 text-[13px] font-bold transition-[background-color,border-color,color] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                            selected
                              ? "border-primary bg-secondary text-secondary-foreground"
                              : "bg-card hover:bg-accent",
                          )}
                        >
                          <span className="truncate">{child.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </>
            )}
          />
        )}
        <FieldError name="categoryId" message={fieldError("categoryId")} />
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={describedBy("accountId")}>
        <legend className="mb-2 text-[13px]/[18px] font-bold text-muted-foreground">Рахунок</legend>
        <Controller
          control={control}
          name="accountId"
          render={({ field }) => (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Рахунки">
              {archivedAccount ? (
                <ArchivedChip
                  label={archivedAccount.name}
                  selected={field.value === archivedAccount.id}
                  onSelect={() => field.onChange(archivedAccount.id)}
                />
              ) : null}
              {options.accounts.map((account) => {
                const selected = field.value === account.id;
                return (
                  <button
                    key={account.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => field.onChange(account.id)}
                    onBlur={field.onBlur}
                    className={cn(
                      "flex h-11 max-w-full pressable items-center rounded-full border px-3.5 text-[13px] font-bold transition-[background-color,border-color,color] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "bg-card hover:bg-accent",
                    )}
                  >
                    <span className="truncate">{account.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        />
        <FieldError name="accountId" message={fieldError("accountId")} />
      </fieldset>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="transaction-date" className="text-[13px] font-bold text-muted-foreground">
            Дата
          </Label>
          <Input
            id="transaction-date"
            type="date"
            aria-invalid={fieldError("date") ? true : undefined}
            aria-describedby={describedBy("date")}
            {...register("date")}
          />
          <FieldError name="date" message={fieldError("date")} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label
            htmlFor="transaction-description"
            className="text-[13px] font-bold text-muted-foreground"
          >
            Опис
          </Label>
          <Input
            id="transaction-description"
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
        {isSubmitting || saved ? "Зберігаємо…" : edit ? "Зберегти зміни" : SAVE_LABELS[type]}
      </Button>
    </form>
  );
}

function FieldError({ name, message }: { name: FieldName; message?: string }) {
  if (!message) return null;
  return (
    <p
      id={`transaction-${name}-error`}
      // Помилки з сервера (архівний рахунок тощо) з'являються під групами чипів без фокуса — оголошуємо.
      aria-live="polite"
      className="text-[13px]/[18px] font-semibold text-destructive"
    >
      {message}
    </p>
  );
}

/**
 * Поточний архівний рахунок чи категорія операції (PRODUCT Q17): чип-«таблетка» з пунктирною
 * рамкою й позначкою «в архіві» (не лише колір). Вибраний, поки його не замінили іншим.
 */
export function ArchivedChip({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex h-11 max-w-full pressable items-center gap-1.5 self-start rounded-full border border-dashed px-3.5 text-[13px] font-bold transition-[background-color,border-color,color] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        selected
          ? "border-foreground bg-foreground text-background"
          : "bg-card text-muted-foreground hover:bg-accent",
      )}
    >
      <span className="truncate">{label}</span>
      <span className="shrink-0 font-semibold opacity-80">· в архіві</span>
    </button>
  );
}
