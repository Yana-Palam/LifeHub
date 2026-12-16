"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import {
  Controller,
  useForm,
  useWatch,
  type FieldValues,
  type Path,
  type UseFormSetError,
} from "react-hook-form";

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
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import {
  createCategoryAction,
  renameCategoryAction,
  type CategoryActionData,
} from "../actions/categories";
import {
  CATEGORY_KIND_LABELS,
  CATEGORY_KINDS,
  type Category,
  type CategoryKind,
  type CategoryOption,
} from "../domain/category";
import {
  categoryCreateSchema,
  categoryRenameSchema,
  type CategoryCreateFormValues,
  type CategoryCreateInput,
  type CategoryRenameFormValues,
  type CategoryRenameInput,
} from "../schemas/category";
import { CategorySelect } from "./category-select";

/**
 * Помилки з `ActionResult` → поля форми (`fieldErrors`), решта — помилка рівня форми.
 * Повертає нічого: форма лишається відкритою з введеними даними.
 */
function applyActionError<T extends FieldValues>(
  error: Extract<ActionResult<unknown>, { ok: false }>["error"],
  fields: readonly string[],
  setError: UseFormSetError<T>,
): void {
  let shown = false;
  for (const [key, messages] of Object.entries(error.fieldErrors ?? {})) {
    const first = messages[0];
    if (!first) continue;
    if (fields.includes(key)) {
      setError(key as Path<T>, { message: first }, { shouldFocus: true });
      shown = true;
    } else if (key === FORM_ERROR_KEY) {
      setError("root", { message: first });
      shown = true;
    }
  }
  if (!shown) setError("root", { message: error.message });
}

const CREATE_FIELDS = ["name", "kind", "parentId"] as const;
type CreateField = (typeof CREATE_FIELDS)[number];

/**
 * Створення категорії чи підкатегорії (FIN-5): назва, тип, батьківська категорія. Вибір батька —
 * лише активні категорії верхнього рівня обраного типу (`parentOptions` з `listCategoryOptions`);
 * зміна типу скидає батька. Кнопка заблокована на час збереження — повторне натискання не
 * створює дубль (рішення дня 9).
 */
export function CategoryCreateForm({
  defaultKind,
  defaultParentId,
  parentOptions,
  onSaved,
}: {
  defaultKind: CategoryKind;
  defaultParentId?: string;
  parentOptions: Readonly<Record<CategoryKind, readonly CategoryOption[]>>;
  /** `kind` — тип створеної категорії (екран перемикає вкладку, якщо він інший). */
  onSaved: (data: CategoryActionData, kind: CategoryKind) => void;
}) {
  const router = useRouter();
  const form = useForm<CategoryCreateFormValues, unknown, CategoryCreateInput>({
    resolver: zodResolver(categoryCreateSchema),
    defaultValues: { name: "", kind: defaultKind, parentId: defaultParentId ?? "" },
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
  const kind = useWatch({ control, name: "kind" });

  const onSubmit = handleSubmit(async () => {
    const values = getValues();
    let result: ActionResult<CategoryActionData>;
    try {
      // Серверу — сирі значення полів: він розбирає їх тією ж схемою сам.
      result = await createCategoryAction(values);
    } catch (error) {
      // Введене лишається у формі, можна повторити (TECHNICAL_PLAN §10).
      const failure = describeActionFailure(error, FORM_FAILURE_MESSAGES);
      if (failure) setError("root", { type: failure.kind, message: failure.message });
      return;
    }
    if (result.ok) onSaved(result.data, values.kind);
    else {
      // Список міг застаріти (зокрема після втраченої відповіді); сервер щойно відповів — оновлюємо.
      if (result.error.code !== "validation") router.refresh();
      applyActionError(result.error, CREATE_FIELDS, setError);
    }
  });

  const fieldError = (name: CreateField) => errors[name]?.message;
  const describedBy = (name: CreateField, hint?: string) =>
    [hint, fieldError(name) ? `category-${name}-error` : undefined].filter(Boolean).join(" ") ||
    undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="category-name">Назва</Label>
        <Input
          id="category-name"
          autoComplete="off"
          placeholder="Наприклад, Спорт"
          aria-invalid={fieldError("name") ? true : undefined}
          aria-describedby={describedBy("name")}
          {...register("name")}
        />
        <FieldError id="category-name-error" message={fieldError("name")} />
      </div>

      <div className="flex flex-col gap-2">
        <span id="category-kind-label" className="text-sm leading-none font-semibold">
          Тип
        </span>
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <ToggleGroup
              type="single"
              aria-labelledby="category-kind-label"
              aria-describedby={describedBy("kind")}
              value={field.value}
              onValueChange={(value) => {
                // Повторний тап по вибраному не знімає вибір: тип обов'язковий.
                if (!value || value === field.value) return;
                field.onChange(value);
                // Батько іншого типу не підходить (тип підкатегорії — як у батька).
                setValue("parentId", "");
              }}
              className="grid w-full grid-cols-2 gap-1 rounded-[14px] bg-muted p-1"
            >
              {CATEGORY_KINDS.map((item) => (
                <ToggleGroupItem
                  key={item}
                  value={item}
                  onBlur={field.onBlur}
                  className="h-11 rounded-[10px]! px-2 text-[13px] font-bold text-muted-foreground transition-[background-color,color,box-shadow] duration-(--dur-base) hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-card sm:text-sm dark:data-[state=on]:bg-input"
                >
                  {CATEGORY_KIND_LABELS[item]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        />
        <FieldError id="category-kind-error" message={fieldError("kind")} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="category-parent">Батьківська категорія</Label>
        <CategorySelect
          id="category-parent"
          options={parentOptions[kind] ?? []}
          emptyLabel="Немає — основна категорія"
          aria-invalid={fieldError("parentId") ? true : undefined}
          aria-describedby={describedBy("parentId", "category-parent-hint")}
          {...register("parentId")}
        />
        <p
          id="category-parent-hint"
          className="text-[13px]/[18px] font-medium text-muted-foreground"
        >
          Оберіть, щоб створити підкатегорію. Підкатегорія має той самий тип.
        </p>
        <FieldError id="category-parentId-error" message={fieldError("parentId")} />
      </div>

      <FormErrorMessage error={errors.root} />

      <Button
        type="submit"
        disabled={isSubmitting}
        className="h-[52px] w-full pressable rounded-[14px] text-base font-extrabold"
      >
        {isSubmitting ? "Зберігаємо…" : "Додати категорію"}
      </Button>
    </form>
  );
}

const RENAME_FIELDS = ["name"] as const;

/** Редагування категорії — лише перейменування (PRODUCT Q13). */
export function CategoryRenameForm({
  category,
  onSaved,
}: {
  category: Category;
  onSaved: (data: CategoryActionData) => void;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CategoryRenameFormValues, unknown, CategoryRenameInput>({
    resolver: zodResolver(categoryRenameSchema),
    defaultValues: { name: category.name },
    mode: "onTouched",
  });

  const onSubmit = handleSubmit(async () => {
    let result: ActionResult<CategoryActionData>;
    try {
      result = await renameCategoryAction(category.id, getValues());
    } catch (error) {
      // Введене лишається у формі, можна повторити (TECHNICAL_PLAN §10).
      const failure = describeActionFailure(error, FORM_FAILURE_MESSAGES);
      if (failure) setError("root", { type: failure.kind, message: failure.message });
      return;
    }
    if (result.ok) onSaved(result.data);
    else {
      // Список міг застаріти (зокрема після втраченої відповіді); сервер щойно відповів — оновлюємо.
      if (result.error.code !== "validation") router.refresh();
      applyActionError(result.error, RENAME_FIELDS, setError);
    }
  });

  const nameError = errors.name?.message;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="category-rename">Назва</Label>
        <Input
          id="category-rename"
          autoComplete="off"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "category-rename-error" : undefined}
          {...register("name")}
        />
        <FieldError id="category-rename-error" message={nameError} />
      </div>

      <FormErrorMessage error={errors.root} />

      <Button
        type="submit"
        disabled={isSubmitting}
        className="h-[52px] w-full pressable rounded-[14px] text-base font-extrabold"
      >
        {isSubmitting ? "Зберігаємо…" : "Зберегти зміни"}
      </Button>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-[13px]/[18px] font-semibold text-destructive">
      {message}
    </p>
  );
}
