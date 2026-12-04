"use client";

import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

import { groupCategoryOptions, type CategoryOption } from "../domain/category";

/**
 * Вибір категорії (DESIGN.md §7, день 11): нативний `<select>` у стилі поля — зручний на
 * телефоні й доступний без додаткових залежностей. Варіанти — лише з `listCategoryOptions`
 * (сервіс), тому архівних категорій тут немає за побудовою (BR-15). Батько з підкатегоріями —
 * група `<optgroup>`: сам батько — перший варіант групи, далі підкатегорії.
 */
export function CategorySelect({
  options,
  emptyLabel,
  className,
  ...props
}: Omit<ComponentProps<"select">, "children"> & {
  options: readonly CategoryOption[];
  /** Варіант з порожнім значенням (наприклад, «Немає — основна категорія»). */
  emptyLabel?: string;
}) {
  return (
    <div className="relative">
      <select
        data-slot="category-select"
        className={cn(
          "h-11 w-full min-w-0 cursor-pointer appearance-none rounded-lg border border-input bg-card py-2 pr-10 pl-3 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-[15px] dark:bg-input/30",
          "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
          className,
        )}
        {...props}
      >
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {groupCategoryOptions(options).map(({ parent, children }) =>
          children.length === 0 ? (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ) : (
            <optgroup key={parent.id} label={parent.name}>
              <option value={parent.id}>{parent.name}</option>
              {children.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.name}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}
