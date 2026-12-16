"use client";

import { Archive, ArchiveRestore, ChevronDown, Plus, Tags, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { cn } from "@/shared/lib/utils";
import { describeActionFailure, type ActionFailure, type ActionResult } from "@/shared/result";
import { toastActionFailure } from "@/shared/ui/action-failure-toast";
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
import { EmptyState } from "@/shared/ui/empty-state";
import { FormErrorMessage, toFormError } from "@/shared/ui/form-error-message";
import { PageHeader } from "@/shared/ui/page-header";
import { ResponsiveSheet } from "@/shared/ui/responsive-sheet";

import {
  archiveCategoryAction,
  deleteCategoryAction,
  restoreCategoryAction,
} from "../actions/categories";
import {
  buildCategoryTree,
  CATEGORY_KIND_PLURAL_LABELS,
  CATEGORY_KINDS,
  formatSubcategoryCount,
  type Category,
  type CategoryKind,
  type CategoryOption,
} from "../domain/category";
import { CategoryCreateForm, CategoryRenameForm } from "./category-form";
import { FinanceTabs } from "./finance-tabs";

type SheetState =
  | { mode: "closed" }
  | { mode: "create"; parentId?: string; kind: CategoryKind }
  | { mode: "edit"; category: Category };
type Confirm = { kind: "archive" | "delete"; category: Category } | null;

/** Порожній стан за типом. */
const EMPTY_TITLES: Readonly<Record<CategoryKind, string>> = {
  expense: "Ще немає категорій витрат",
  income: "Ще немає категорій доходів",
};

/**
 * Екран «Категорії» (DESIGN.md §7, roadmap день 11; FIN-5, BR-15, PRODUCT Q13): вкладки
 * «Витрати / Доходи» (у URL), активні категорії деревом двох рівнів, архівні — згорнутим блоком.
 * Створення й перейменування — у висувній панелі (телефон) / діалозі (desktop); архівування й
 * видалення — з підтвердженням. Список оновлює `revalidatePath` у Server Action.
 */
export function CategoriesView({
  kind,
  categories,
  parentOptions,
}: {
  kind: CategoryKind;
  /** Усі категорії, включно з архівними, обох типів. */
  categories: readonly Category[];
  /** Варіанти вибору батька (активні, верхній рівень) — для форми створення. */
  parentOptions: Readonly<Record<CategoryKind, readonly CategoryOption[]>>;
}) {
  const [sheet, setSheet] = useState<SheetState>({ mode: "closed" });
  // Окремий прапорець відкриття: під час анімації закриття вміст панелі ще видно.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [pending, startTransition] = useTransition();
  /** Збій дії з відкритої панелі чи діалогу — показуємо в ній: toast під модальним вікном недоступний. */
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const router = useRouter();

  const byId = new Map(categories.map((category) => [category.id, category]));
  const ofKind = categories.filter((category) => category.kind === kind);
  const active = ofKind.filter((category) => category.archivedAt === null);
  const archived = ofKind.filter((category) => category.archivedAt !== null);
  const tree = buildCategoryTree(active);
  const activeChildrenCount = (id: string) =>
    active.filter((category) => category.parentId === id).length;
  const parentName = (category: Category) =>
    category.parentId ? (byId.get(category.parentId)?.name ?? null) : null;

  const openCreate = (parentId?: string) => {
    setSheet({ mode: "create", parentId, kind });
    setSheetOpen(true);
  };
  const openEdit = (category: Category) => {
    setFailure(null);
    setSheet({ mode: "edit", category });
    setSheetOpen(true);
  };
  const closeSheet = () => setSheetOpen(false);

  /** Дія без форми: toast з результатом, помилка — пояснення в панелі або toast. */
  const run = (
    action: () => Promise<ActionResult<unknown>>,
    successMessage: string,
    onSuccess?: () => void,
  ) => {
    setFailure(null);
    startTransition(async () => {
      let result: ActionResult<unknown>;
      try {
        result = await action();
      } catch (error) {
        const described = describeActionFailure(error);
        if (confirm || sheetOpen) setFailure(described);
        else toastActionFailure(described);
        return;
      }
      if (result.ok) {
        toast.success(successMessage);
        onSuccess?.();
      } else {
        toast.error(result.error.message);
        // Стан на сервері інший, ніж у списку (зокрема після втраченої відповіді) — оновлюємо.
        router.refresh();
      }
      setConfirm(null);
    });
  };

  const restore = (category: Category) =>
    run(
      () => restoreCategoryAction(category.id),
      `Категорію «${category.name}» відновлено`,
      closeSheet,
    );

  const confirmAction = () => {
    if (!confirm) return;
    const { kind: action, category } = confirm;
    if (action === "archive") {
      run(
        () => archiveCategoryAction(category.id),
        `Категорію «${category.name}» архівовано`,
        closeSheet,
      );
    } else {
      run(
        () => deleteCategoryAction(category.id),
        `Категорію «${category.name}» видалено`,
        closeSheet,
      );
    }
  };

  const editing = sheet.mode === "edit" ? sheet.category : undefined;
  const editingIsParent = editing ? editing.parentId === null : false;
  const confirmChildren =
    confirm?.kind === "archive" && confirm.category.parentId === null
      ? activeChildrenCount(confirm.category.id)
      : 0;

  return (
    <>
      <PageHeader
        title="Фінанси"
        actions={
          <Button
            type="button"
            onClick={() => openCreate()}
            aria-label="Додати категорію"
            className="pressable rounded-full px-4 font-extrabold shadow-primary-glow"
          >
            <Plus className="size-5" strokeWidth={2.5} aria-hidden="true" />
            Категорія
          </Button>
        }
      >
        <FinanceTabs active="/finance/categories" />
      </PageHeader>

      <div className="mx-auto flex max-w-[1200px] stagger flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        <KindTabs active={kind} />

        {tree.length > 0 ? (
          <section aria-labelledby="categories-active" className="flex flex-col gap-2">
            <h2
              id="categories-active"
              className="px-1 text-[13px]/[18px] font-semibold text-muted-foreground"
            >
              {CATEGORY_KIND_PLURAL_LABELS[kind]} · {active.length}
            </h2>
            <ul className="overflow-hidden rounded-card bg-card text-card-foreground shadow-card dark:border">
              {tree.map((node) => (
                <li key={node.id} className="border-b last:border-b-0">
                  <CategoryRow
                    category={node}
                    caption={
                      node.children.length > 0 ? formatSubcategoryCount(node.children.length) : null
                    }
                    onOpen={() => openEdit(node)}
                  />
                  {node.children.length > 0 ? (
                    <ul aria-label={`Підкатегорії «${node.name}»`}>
                      {node.children.map((child) => (
                        <li key={child.id} className="border-t">
                          <CategoryRow
                            category={child}
                            parentName={node.name}
                            onOpen={() => openEdit(child)}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <EmptyState
            icon={Tags}
            title={EMPTY_TITLES[kind]}
            description="Категорії допомагають бачити, куди йдуть і звідки приходять гроші."
            action={
              <Button
                type="button"
                onClick={() => openCreate()}
                className="pressable font-extrabold"
              >
                <Plus className="size-5" aria-hidden="true" />
                Додати категорію
              </Button>
            }
          />
        )}

        {archived.length > 0 ? (
          <details className="group flex flex-col gap-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-[13px]/[18px] font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-4 -rotate-90 transition-transform duration-(--dur-base) group-open:rotate-0"
                aria-hidden="true"
              />
              Архівні · {archived.length}
            </summary>
            <ul className="mt-2 overflow-hidden rounded-card bg-card text-card-foreground shadow-card dark:border">
              {archived.map((category) => {
                const parent = parentName(category);
                const label = parent ? `${parent} › ${category.name}` : category.name;
                return (
                  <li key={category.id} className="flex items-center border-b pr-3 last:border-b-0">
                    <CategoryRow
                      category={category}
                      title={label}
                      parentName={parent}
                      onOpen={() => openEdit(category)}
                      muted
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => restore(category)}
                      aria-label={`Відновити категорію «${label}»`}
                      // На телефоні лише іконка — кнопка 44 × 44 px (DESIGN.md §4).
                      className="min-w-11 shrink-0 pressable rounded-full font-bold"
                    >
                      <ArchiveRestore className="size-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Відновити</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </div>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={editing ? "Категорія" : "Нова категорія"}
        description={
          editing?.archivedAt
            ? "Категорія в архіві: її не пропонують для нових операцій"
            : editing
              ? editing.parentId
                ? `Підкатегорія «${parentName(editing) ?? ""}»`
                : "Назва категорії"
              : "Категорія доходів чи витрат або підкатегорія"
        }
      >
        {sheet.mode === "create" ? (
          <CategoryCreateForm
            // Новий ключ — нова форма для кожного відкриття.
            key={`new-${sheet.kind}-${sheet.parentId ?? ""}`}
            defaultKind={sheet.kind}
            defaultParentId={sheet.parentId}
            parentOptions={parentOptions}
            onSaved={(data, createdKind) => {
              toast.success(`Категорію «${data.name}» створено`);
              closeSheet();
              // Категорію іншого типу видно на іншій вкладці — переходимо туди.
              if (createdKind !== kind) router.push(kindHref(createdKind));
            }}
          />
        ) : null}
        {editing ? (
          <div className="flex flex-col gap-4">
            <CategoryRenameForm
              key={editing.id}
              category={editing}
              onSaved={(data) => {
                toast.success(`Зміни в «${data.name}» збережено`);
                closeSheet();
              }}
            />
            {editingIsParent && !editing.archivedAt ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => openCreate(editing.id)}
                className="pressable font-bold"
              >
                <Plus className="size-4" aria-hidden="true" />
                Підкатегорія
              </Button>
            ) : null}
            {confirm ? null : <FormErrorMessage error={toFormError(failure)} />}
            <div className="grid grid-cols-2 gap-2">
              {editing.archivedAt ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => restore(editing)}
                  className="pressable font-bold"
                >
                  <ArchiveRestore className="size-4" aria-hidden="true" />
                  Відновити
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => setConfirm({ kind: "archive", category: editing })}
                  className="pressable font-bold"
                >
                  <Archive className="size-4" aria-hidden="true" />
                  Архівувати
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => setConfirm({ kind: "delete", category: editing })}
                className="pressable font-bold text-destructive hover:bg-expense-soft hover:text-destructive"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Видалити
              </Button>
            </div>
          </div>
        ) : null}
      </ResponsiveSheet>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (open || pending) return;
          setConfirm(null);
          setFailure(null);
        }}
      >
        <AlertDialogContent>
          {confirm ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirm.kind === "archive" ? "Архівувати" : "Видалити"} категорію «
                  {confirm.category.name}»?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirm.kind === "archive"
                    ? `${
                        confirmChildren > 0
                          ? `Категорія і ${formatSubcategoryCount(confirmChildren)} зникнуть`
                          : "Категорія зникне"
                      } з вибору для нових операцій. Історія збережеться, категорію можна відновити з архіву.`
                    : "Категорію буде видалено назавжди. Це не можна скасувати. Категорію з підкатегоріями чи операціями видалити не можна — лише архівувати."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <FormErrorMessage error={toFormError(failure)} />
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Скасувати</AlertDialogCancel>
                <AlertDialogAction
                  variant={confirm.kind === "delete" ? "destructive" : "default"}
                  disabled={pending}
                  onClick={(event) => {
                    // Закриваємо діалог лише після відповіді сервера.
                    event.preventDefault();
                    confirmAction();
                  }}
                >
                  {confirm.kind === "archive" ? "Архівувати" : "Видалити"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Адреса вкладки типу: витрати — без параметра (за замовчуванням). */
function kindHref(kind: CategoryKind): string {
  return kind === "expense" ? "/finance/categories" : `/finance/categories?kind=${kind}`;
}

/** Сегмент «Витрати / Доходи» — посилання, тож вибір живе в URL і переживає перезавантаження. */
function KindTabs({ active }: { active: CategoryKind }) {
  return (
    <nav aria-label="Тип категорій">
      <ul className="grid grid-cols-2 gap-1 rounded-[14px] bg-muted p-1 md:max-w-sm">
        {CATEGORY_KINDS.map((kind) => {
          const current = kind === active;
          return (
            <li key={kind}>
              <Link
                href={kindHref(kind)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-11 pressable items-center justify-center rounded-[10px] text-sm font-bold transition-[background-color,color,box-shadow] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                  current
                    ? "bg-card text-foreground shadow-card dark:bg-input"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {CATEGORY_KIND_PLURAL_LABELS[kind]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Рядок категорії: перша літера в колі (верхній рівень) або відступ (підкатегорія), назва і
 * підпис. Тап — редагування.
 */
function CategoryRow({
  category,
  title = category.name,
  caption = null,
  parentName = null,
  onOpen,
  muted = false,
}: {
  category: Category;
  title?: string;
  caption?: string | null;
  parentName?: string | null;
  onOpen: () => void;
  muted?: boolean;
}) {
  const isChild = category.parentId !== null;
  const description = [
    title,
    caption,
    isChild && parentName ? `підкатегорія «${parentName}»` : null,
    muted ? "в архіві" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${description}. Змінити`}
      className={cn(
        "flex w-full min-w-0 flex-1 items-center gap-3 px-4 text-left transition-colors duration-(--dur-fast) hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        isChild && !muted ? "min-h-[52px] py-2 pl-[68px]" : "min-h-16 py-3",
      )}
    >
      {isChild && !muted ? null : (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-base font-extrabold text-secondary-foreground",
            muted && "opacity-60",
          )}
        >
          {category.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "truncate",
            isChild && !muted ? "text-[15px]/[22px] font-medium" : "text-base/[22px] font-bold",
            muted && "text-muted-foreground",
          )}
        >
          {title}
        </span>
        {caption ? (
          <span className="truncate text-[13px]/[18px] font-medium text-muted-foreground">
            {caption}
          </span>
        ) : null}
      </span>
    </button>
  );
}
