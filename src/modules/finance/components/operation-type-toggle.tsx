"use client";

import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import {
  TRANSACTION_TYPE_LABELS,
  type IncomeExpenseType,
  type TransactionType,
} from "../domain/transaction";

/**
 * Введене в новій операції, що переходить між формою доходу/витрати і формою переказу при зміні
 * типу (день 19): сума, дата, рахунок («звідки» для переказу) і опис зберігаються; категорія й
 * рахунок «куди» — ні. `type` — тип доходу/витрати, з яким відкрити форму доходу/витрати.
 */
export interface OperationDraft {
  type: IncomeExpenseType;
  amount: string;
  date: string;
  accountId: string;
  description: string;
}

/** Порядок сегментів, як у макеті AddExpense: витрата (за замовчуванням), дохід, переказ. */
const OPERATION_TYPES = ["expense", "income", "transfer"] as const satisfies TransactionType[];

/** Підказка під неактивним сегментом у редагуванні (USER_FLOWS §4). */
export const OPERATION_TYPE_HINT = "Тип не змінюється — видаліть операцію й створіть нову";

/**
 * Сегмент типу операції «Витрата / Дохід / Переказ» (DESIGN.md §7, макет AddExpense) — спільний
 * для форми доходу/витрати і форми переказу (день 19). У редагуванні неактивний з підказкою: тип
 * наявної операції не змінюється. Повторний тап по вибраному не знімає вибір.
 */
export function OperationTypeToggle({
  value,
  onChange,
  disabled = false,
  hintId,
}: {
  value: TransactionType;
  onChange: (value: TransactionType) => void;
  disabled?: boolean;
  /** id підказки під сегментом (у редагуванні). */
  hintId: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <ToggleGroup
        type="single"
        aria-label="Тип операції"
        disabled={disabled}
        aria-describedby={disabled ? hintId : undefined}
        value={value}
        onValueChange={(next) => {
          if (!next || next === value) return;
          onChange(next as TransactionType);
        }}
        className="grid w-full grid-cols-3 gap-1 rounded-[14px] bg-muted p-1"
      >
        {OPERATION_TYPES.map((type) => (
          <ToggleGroupItem
            key={type}
            value={type}
            className="h-10 rounded-[10px]! text-sm font-bold text-muted-foreground transition-[background-color,color,box-shadow] duration-(--dur-base) hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-card data-[state=on]:disabled:opacity-100 dark:data-[state=on]:bg-input"
          >
            {TRANSACTION_TYPE_LABELS[type]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {disabled ? (
        <p id={hintId} className="px-1 text-[13px]/[18px] font-medium text-muted-foreground">
          {OPERATION_TYPE_HINT}
        </p>
      ) : null}
    </div>
  );
}
