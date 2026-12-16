"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldPath } from "react-hook-form";

import { DATE_MESSAGES, todayInKyiv } from "@/shared/dates";
import { kopecksToMoneyInput } from "@/shared/money";
import {
  describeActionFailure,
  FORM_ERROR_KEY,
  FORM_FAILURE_MESSAGES,
  type ActionResult,
} from "@/shared/result";
import { Button } from "@/shared/ui/button";
import { FormErrorMessage } from "@/shared/ui/form-error-message";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { MoneyInput } from "@/shared/ui/money-input";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import {
  createAccountAction,
  updateAccountAction,
  type AccountActionData,
} from "../actions/accounts";
import { ACCOUNT_KIND_LABELS, ACCOUNT_KINDS, type Account } from "../domain/account";
import { accountInputSchema, type AccountFormValues, type AccountInput } from "../schemas/account";

const FIELDS = ["name", "kind", "openingBalance", "openingDate"] as const;
type FieldName = (typeof FIELDS)[number];

function isField(key: string): key is FieldName {
  return (FIELDS as readonly string[]).includes(key);
}

function defaultValues(account?: Account): AccountFormValues {
  if (!account) {
    return { name: "", kind: "bank", openingBalance: "", openingDate: todayInKyiv() };
  }
  return {
    name: account.name,
    kind: account.kind,
    openingBalance: kopecksToMoneyInput(account.openingBalance),
    openingDate: account.openingDate,
  };
}

/**
 * Форма рахунку (FIN-1, FIN-2): назва, тип, початковий баланс, дата. Та сама Zod-схема, що й у
 * Server Action; помилки сервера (дубль назви тощо) — під полями. Кнопка заблокована на час
 * збереження — так повторне натискання не створює дубль (рішення дня 9, TECHNICAL_PLAN §5).
 */
export function AccountForm({
  account,
  onSaved,
}: {
  /** Рахунок для редагування; без нього — створення. */
  account?: Account;
  onSaved: (data: AccountActionData) => void;
}) {
  const router = useRouter();
  const form = useForm<AccountFormValues, unknown, AccountInput>({
    resolver: zodResolver(accountInputSchema),
    defaultValues: defaultValues(account),
    mode: "onTouched",
  });
  const {
    control,
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors, isSubmitting },
  } = form;
  const editing = Boolean(account);

  const onSubmit = handleSubmit(async () => {
    // Серверу — сирі значення полів: він розбирає їх тією ж схемою сам.
    const values = getValues();
    // Порожня дата означає «сьогодні» лише для нового рахунку (FIN-2); у редагуванні вона
    // непомітно змінила б дату наявного балансу — вимагаємо дату явно.
    if (account && !values.openingDate?.trim()) {
      setError("openingDate", { message: DATE_MESSAGES.empty }, { shouldFocus: true });
      return;
    }
    let result: ActionResult<AccountActionData>;
    try {
      result = account
        ? await updateAccountAction(account.id, values)
        : await createAccountAction(values);
    } catch (error) {
      // Введене лишається у формі, можна повторити (TECHNICAL_PLAN §10).
      const failure = describeActionFailure(error, FORM_FAILURE_MESSAGES);
      if (failure) setError("root", { type: failure.kind, message: failure.message });
      return;
    }
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    // Список міг застаріти (зокрема після втраченої відповіді); сервер щойно відповів — оновлюємо.
    if (result.error.code !== "validation") router.refresh();
    const { fieldErrors, message } = result.error;
    let shownOnField = false;
    for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
      const first = messages[0];
      if (!first) continue;
      if (isField(key)) {
        setError(key as FieldPath<AccountFormValues>, { message: first }, { shouldFocus: true });
        shownOnField = true;
      } else if (key === FORM_ERROR_KEY) {
        setError("root", { message: first });
        shownOnField = true;
      }
    }
    if (!shownOnField) setError("root", { message });
  });

  const fieldError = (name: FieldName) => errors[name]?.message;
  const describedBy = (name: FieldName, hint?: string) =>
    [hint, fieldError(name) ? `account-${name}-error` : undefined].filter(Boolean).join(" ") ||
    undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-name">Назва</Label>
        <Input
          id="account-name"
          autoComplete="off"
          placeholder="Наприклад, Monobank"
          aria-invalid={fieldError("name") ? true : undefined}
          aria-describedby={describedBy("name")}
          {...register("name")}
        />
        <FieldError name="name" message={fieldError("name")} />
      </div>

      <div className="flex flex-col gap-2">
        <span id="account-kind-label" className="text-sm leading-none font-semibold">
          Тип
        </span>
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <ToggleGroup
              type="single"
              aria-labelledby="account-kind-label"
              aria-describedby={describedBy("kind")}
              value={field.value}
              onValueChange={(value) => {
                // Повторний тап по вибраному не знімає вибір: тип обов'язковий.
                if (value) field.onChange(value);
              }}
              // Ширина сегмента — за текстом: «Накопичувальний» не влазить у третину 375 px.
              className="flex w-full gap-1 rounded-[14px] bg-muted p-1"
            >
              {ACCOUNT_KINDS.map((kind) => (
                <ToggleGroupItem
                  key={kind}
                  value={kind}
                  onBlur={field.onBlur}
                  className="h-11 flex-auto shrink rounded-[10px]! px-2 text-[13px] font-bold text-muted-foreground transition-[background-color,color,box-shadow] duration-(--dur-base) hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-card sm:text-sm dark:data-[state=on]:bg-input"
                >
                  {ACCOUNT_KIND_LABELS[kind]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        />
        <FieldError name="kind" message={fieldError("kind")} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="account-opening-balance">Початковий баланс</Label>
        <Controller
          control={control}
          name="openingBalance"
          render={({ field }) => (
            <MoneyInput
              id="account-opening-balance"
              ref={field.ref}
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              allowNegative
              size="lg"
              // Не «0,00»: порожнє поле — не нуль, його треба заповнити.
              placeholder="Сума"
              aria-invalid={fieldError("openingBalance") ? true : undefined}
              aria-describedby={describedBy("openingBalance", "account-opening-balance-hint")}
            />
          )}
        />
        <p
          id="account-opening-balance-hint"
          className="text-[13px]/[18px] font-medium text-muted-foreground"
        >
          {editing
            ? "Зміна початкового балансу змінить баланс рахунку."
            : "Скільки грошей на рахунку зараз. Мінус — для боргу чи кредитки (кнопка «±»)."}
        </p>
        <FieldError name="openingBalance" message={fieldError("openingBalance")} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="account-opening-date">Дата початкового балансу</Label>
        <Input
          id="account-opening-date"
          type="date"
          aria-invalid={fieldError("openingDate") ? true : undefined}
          aria-describedby={describedBy("openingDate")}
          {...register("openingDate")}
        />
        <FieldError name="openingDate" message={fieldError("openingDate")} />
      </div>

      <FormErrorMessage error={errors.root} />

      <Button
        type="submit"
        disabled={isSubmitting}
        className="h-[52px] w-full pressable rounded-[14px] text-base font-extrabold"
      >
        {isSubmitting ? "Зберігаємо…" : editing ? "Зберегти зміни" : "Додати рахунок"}
      </Button>
    </form>
  );
}

function FieldError({ name, message }: { name: FieldName; message?: string }) {
  if (!message) return null;
  return (
    <p id={`account-${name}-error`} className="text-[13px]/[18px] font-semibold text-destructive">
      {message}
    </p>
  );
}
