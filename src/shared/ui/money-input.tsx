"use client";

import * as React from "react";

import { cn } from "@/shared/lib/utils";
import { normalizeMoneyInput, toggleMoneySign } from "@/shared/money";

/**
 * Поле суми (DESIGN.md §6, TECHNICAL_PLAN §4): значення — рядок у гривнях («1 234,56»),
 * копійки з нього отримує лише Zod-схема через `parseUah`. Цифрова клавіатура
 * (`inputMode="decimal"`), після виходу з поля — охайний формат; некоректний текст лишається,
 * щоб показати помилку. `allowNegative` додає кнопку «±» — на цифровій клавіатурі iOS мінуса
 * немає. `size="lg"` — велика сума по центру, як у формі операції.
 */
export function MoneyInput({
  value,
  onValueChange,
  onBlur,
  allowNegative = false,
  size = "default",
  className,
  disabled,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type" | "inputMode" | "size"> & {
  value: string;
  onValueChange: (value: string) => void;
  allowNegative?: boolean;
  size?: "default" | "lg";
}) {
  const large = size === "lg";
  const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";

  return (
    <div
      data-slot="money-input"
      data-invalid={invalid || undefined}
      className={cn(
        "flex w-full items-center gap-1 rounded-lg border border-input bg-card px-3 shadow-xs transition-[color,box-shadow] dark:bg-input/30",
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        "data-invalid:border-destructive data-invalid:ring-destructive/20 dark:data-invalid:ring-destructive/40",
        large ? "h-16" : "h-11",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      {allowNegative ? (
        <button
          type="button"
          aria-label="Змінити знак суми"
          disabled={disabled}
          onClick={() => onValueChange(toggleMoneySign(value))}
          className="-ml-1 flex size-11 shrink-0 pressable items-center justify-center rounded-full text-lg font-bold text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          ±
        </button>
      ) : null}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        data-slot="money-input-field"
        value={value}
        disabled={disabled}
        onChange={(event) => onValueChange(event.target.value)}
        onBlur={(event) => {
          const normalized = normalizeMoneyInput(value, { allowNegative });
          if (normalized !== value) onValueChange(normalized);
          onBlur?.(event);
        }}
        className={cn(
          "h-full w-full min-w-0 bg-transparent font-bold tabular-nums outline-none placeholder:font-semibold placeholder:text-muted-foreground",
          large
            ? "text-center text-[32px]/[40px] font-extrabold tracking-tight"
            : "text-base md:text-[15px]",
        )}
        {...props}
      />
      <span
        aria-hidden="true"
        className={cn(
          "shrink-0 font-bold text-muted-foreground",
          large ? "text-2xl" : "text-base md:text-[15px]",
        )}
      >
        ₴
      </span>
    </div>
  );
}
