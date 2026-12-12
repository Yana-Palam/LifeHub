"use client";

import { Check, ChevronDown, LoaderCircle, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";

import {
  addDays,
  isIsoDate,
  monthBounds,
  weekBounds,
  type DateRange,
  type IsoDate,
} from "@/shared/dates";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ResponsiveSheet } from "@/shared/ui/responsive-sheet";

import {
  historyCategoryLabel,
  type HistoryAccountOption,
  type HistoryCategoryOption,
} from "../domain/history-filter-options";
import type { TransactionType } from "../domain/transaction";
import {
  formatHistoryPeriod,
  hasActiveFilters,
  HISTORY_QUERY_MAX_LENGTH,
  historyFiltersToSearchParams,
  type HistoryFilters,
} from "../domain/transaction-history";

/** Затримка пошуку після останнього введеного символу. */
const SEARCH_DEBOUNCE_MS = 300;

const TYPE_OPTIONS: readonly { value: TransactionType | undefined; label: string }[] = [
  { value: undefined, label: "Усі типи" },
  { value: "expense", label: "Витрати" },
  { value: "income", label: "Доходи" },
  { value: "transfer", label: "Перекази" },
];

type SheetKind = "period" | "account" | "category" | "type";

const SHEET_TITLES: Record<SheetKind, { title: string; description: string }> = {
  period: { title: "Період", description: "За які дати показати операції" },
  account: { title: "Рахунок", description: "Операції рахунку й перекази з нього та на нього" },
  category: { title: "Категорія", description: "Категорія разом з її підкатегоріями" },
  type: { title: "Тип операції", description: "Витрати, доходи чи перекази" },
};

/** Текст поля → запит фільтра: обрізаний, порожній — без пошуку. */
function searchQuery(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** URL історії з фільтрами; без фільтрів — просто `/finance`. */
function historyHref(filters: HistoryFilters): string {
  const query = historyFiltersToSearchParams(filters).toString();
  return query ? `/finance?${query}` : "/finance";
}

/** Чип фільтра: активний — рамка `--primary` і фон `--secondary` (макет Transactions). */
function FilterChip({
  active,
  disabled,
  label,
  srLabel,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  srLabel: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-label={`${srLabel}: ${label}`}
      className={cn(
        "flex h-11 max-w-[16rem] shrink-0 pressable items-center gap-1 rounded-full border px-3.5 text-[13px] font-bold transition-[background-color,border-color,color] duration-(--dur-base) focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50",
        active
          ? "border-primary bg-secondary text-secondary-foreground"
          : "bg-card text-foreground hover:bg-accent",
      )}
    >
      <span className="truncate">{label}</span>
      <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

/** Рядок вибору в панелі: вибраний — галочка й `aria-pressed`. */
function OptionRow({
  selected,
  onSelect,
  children,
  muted,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[15px] font-medium transition-colors duration-(--dur-fast) hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          selected && "font-bold text-secondary-foreground",
          muted && !selected && "text-muted-foreground",
        )}
      >
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {selected ? <Check className="size-5 shrink-0 text-primary" aria-hidden="true" /> : null}
      </button>
    </li>
  );
}

/** Підпис групи варіантів у панелі. */
function GroupHeading({ children }: { children: ReactNode }) {
  return (
    <p className="px-3 pt-3 pb-1 text-xs/4 font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </p>
  );
}

function sameRange(filters: HistoryFilters, range: DateRange | null): boolean {
  return range === null
    ? filters.from === undefined && filters.to === undefined
    : filters.from === range.start && filters.to === range.end;
}

/** Вибір періоду: пресети за сьогоднішньою датою за Києвом і свій період двома датами. */
function PeriodPicker({
  filters,
  today,
  onApply,
}: {
  filters: HistoryFilters;
  today: IsoDate;
  onApply: (range: { from?: IsoDate; to?: IsoDate }) => void;
}) {
  const thisMonth = monthBounds(today);
  const presets: { label: string; range: DateRange | null }[] = [
    { label: "Увесь час", range: null },
    { label: "Цей тиждень", range: weekBounds(today) },
    { label: "Цей місяць", range: thisMonth },
    { label: "Минулий місяць", range: monthBounds(addDays(thisMonth.start, -1)) },
  ];
  const presetSelected = presets.some((preset) => sameRange(filters, preset.range));
  const [from, setFrom] = useState<string>(filters.from ?? "");
  const [to, setTo] = useState<string>(filters.to ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const start = from === "" ? undefined : from;
    const end = to === "" ? undefined : to;
    if ((start !== undefined && !isIsoDate(start)) || (end !== undefined && !isIsoDate(end))) {
      setError("Некоректна дата");
      return;
    }
    if (start && end && start > end) {
      setError("Дата «З» пізніша за дату «По»");
      return;
    }
    onApply({ from: start, to: end });
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col">
        {presets.map((preset) => (
          <OptionRow
            key={preset.label}
            selected={sameRange(filters, preset.range)}
            onSelect={() => onApply({ from: preset.range?.start, to: preset.range?.end })}
          >
            {preset.label}
            {preset.range ? (
              <span className="block text-[13px]/[18px] font-medium text-muted-foreground">
                {formatHistoryPeriod({ from: preset.range.start, to: preset.range.end })}
              </span>
            ) : null}
          </OptionRow>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3 border-t px-3 pt-4">
        <p className="text-[15px] font-bold">
          Свій період
          {!presetSelected ? <span className="sr-only"> (вибрано)</span> : null}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="history-period-from">З</Label>
            <Input
              id="history-period-from"
              type="date"
              value={from}
              max={to || undefined}
              aria-invalid={error !== null}
              onChange={(event) => {
                setFrom(event.target.value);
                setError(null);
              }}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="history-period-to">По</Label>
            <Input
              id="history-period-to"
              type="date"
              value={to}
              min={from || undefined}
              aria-invalid={error !== null}
              onChange={(event) => {
                setTo(event.target.value);
                setError(null);
              }}
            />
          </div>
        </div>
        {error ? (
          <p role="alert" className="text-[13px]/[18px] font-semibold text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full pressable font-extrabold">
          Застосувати
        </Button>
      </form>
    </div>
  );
}

/**
 * Пошук і чипи фільтрів історії (FIN-7, roadmap день 20; DESIGN.md §7 «Історія операцій»).
 * Стан — лише в URL: вибір у панелі змінює адресу (`router.push`, «Назад» повертає попередні
 * фільтри), пошук — із затримкою `router.replace`, щоб кожна літера не ставала кроком історії.
 * Сервер перерендерює сторінку з новою першою сторінкою історії.
 */
export function HistoryFilterBar({
  filters,
  accounts,
  categories,
  today,
}: {
  filters: HistoryFilters;
  accounts: readonly HistoryAccountOption[];
  categories: {
    expense: readonly HistoryCategoryOption[];
    income: readonly HistoryCategoryOption[];
  };
  /** Сьогодні за Києвом — з сервера: пресети періоду однакові на сервері й клієнті. */
  today: IsoDate;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [text, setText] = useState(filters.query ?? "");
  /** Запит, з яким компонент востаннє сам змінив URL (або який прийшов ззовні). */
  const [sentQuery, setSentQuery] = useState(filters.query);
  const [syncedQuery, setSyncedQuery] = useState(filters.query);

  // Запит в URL змінився ззовні («Назад», посилання) — поле показує його. Відлуння власної
  // навігації (сервер відповів на запит, який уже надіслали) поле не чіпає: інакше літери,
  // дописані, поки йшла відповідь, зникли б.
  if (syncedQuery !== filters.query) {
    setSyncedQuery(filters.query);
    if (filters.query !== sentQuery) {
      setSentQuery(filters.query);
      setText(filters.query ?? "");
    }
  }

  function navigate(next: HistoryFilters, mode: "push" | "replace" = "push") {
    setSentQuery(next.query);
    const href = historyHref(next);
    startTransition(() => {
      if (mode === "push") router.push(href, { scroll: false });
      else router.replace(href, { scroll: false });
    });
  }

  /** Вибір у панелі; пошук — поточний текст поля, щоб відкладений пошук не перебив вибір. */
  function apply(patch: Partial<HistoryFilters>) {
    setSheetOpen(false);
    navigate({ ...filters, query: searchQuery(text), ...patch });
  }

  // Пошук із затримкою: навігація лише коли обрізаний текст відрізняється від надісланого. Явна
  // навігація (чип, «Скинути») оновлює `sentQuery` — тож відкладений пошук зі старими фільтрами
  // після неї не запускається й не перебиває її.
  useEffect(() => {
    const query = searchQuery(text);
    if (query === sentQuery) return;
    const timer = setTimeout(() => navigate({ ...filters, query }, "replace"), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // navigate — нова функція щорендеру; залежимо від тексту, надісланого запиту й фільтрів.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, sentQuery, filters]);

  function open(kind: SheetKind) {
    setSheet(kind);
    setSheetOpen(true);
  }

  const allCategories = [...categories.expense, ...categories.income];
  const selectedAccount = accounts.find((account) => account.id === filters.accountId);
  const selectedCategory = allCategories.find((category) => category.id === filters.categoryId);
  const periodLabel = formatHistoryPeriod(filters);
  const typeLabel = TYPE_OPTIONS.find((option) => option.value === filters.type)?.label;
  // Категорії лише типу, вибраного у фільтрі «Тип»; переказ категорії не має (BR-13).
  const categoryKinds = (["expense", "income"] as const).filter(
    (kind) => filters.type === undefined || filters.type === kind,
  );

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <form role="search" onSubmit={(event) => event.preventDefault()}>
        <label className="flex h-11 items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
          {pending ? (
            <LoaderCircle className="size-5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="size-5 shrink-0" aria-hidden="true" />
          )}
          <span className="sr-only">Пошук за описом</span>
          <input
            type="search"
            value={text}
            maxLength={HISTORY_QUERY_MAX_LENGTH}
            placeholder="Пошук за описом"
            onChange={(event) => setText(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-[15px] [&::-webkit-search-cancel-button]:hidden"
          />
          {text !== "" ? (
            <button
              type="button"
              aria-label="Очистити пошук"
              onClick={() => setText("")}
              className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </label>
      </form>

      <div
        role="group"
        aria-label="Фільтри операцій"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        <FilterChip
          srLabel="Період"
          label={periodLabel ?? "Увесь час"}
          active={periodLabel !== null}
          onClick={() => open("period")}
        />
        <FilterChip
          srLabel="Рахунок"
          label={filters.accountId ? (selectedAccount?.name ?? "Невідомий рахунок") : "Усі рахунки"}
          active={filters.accountId !== undefined}
          onClick={() => open("account")}
        />
        <FilterChip
          srLabel="Категорія"
          label={
            filters.categoryId
              ? selectedCategory
                ? historyCategoryLabel(selectedCategory)
                : "Невідома категорія"
              : "Усі категорії"
          }
          active={filters.categoryId !== undefined}
          disabled={filters.type === "transfer" && filters.categoryId === undefined}
          onClick={() => open("category")}
        />
        <FilterChip
          srLabel="Тип"
          label={typeLabel ?? "Усі типи"}
          active={filters.type !== undefined}
          onClick={() => open("type")}
        />
        {hasActiveFilters(filters) ? (
          <button
            type="button"
            onClick={() => {
              setText("");
              navigate({});
            }}
            className="flex h-11 shrink-0 pressable items-center gap-1 rounded-full px-3 text-[13px] font-bold text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
            Скинути
          </button>
        ) : null}
      </div>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={SHEET_TITLES[sheet ?? "type"].title}
        description={SHEET_TITLES[sheet ?? "type"].description}
      >
        <div className="-mx-2 max-h-[60dvh] overflow-y-auto px-2 pb-4 md:max-h-[65dvh]">
          {sheet === "period" ? (
            <PeriodPicker
              key={`${filters.from}-${filters.to}`}
              filters={filters}
              today={today}
              onApply={(range) => apply(range)}
            />
          ) : null}

          {sheet === "type" ? (
            <ul className="flex flex-col">
              {TYPE_OPTIONS.map((option) => (
                <OptionRow
                  key={option.label}
                  selected={filters.type === option.value}
                  onSelect={() => {
                    // Категорія іншого виду з новим типом нічого б не знайшла — скидаємо її.
                    const keepCategory =
                      option.value === undefined || selectedCategory?.kind === option.value;
                    apply({
                      type: option.value,
                      categoryId: keepCategory ? filters.categoryId : undefined,
                    });
                  }}
                >
                  {option.label}
                </OptionRow>
              ))}
            </ul>
          ) : null}

          {sheet === "account" ? (
            <ul className="flex flex-col">
              <OptionRow
                selected={filters.accountId === undefined}
                onSelect={() => apply({ accountId: undefined })}
              >
                Усі рахунки
              </OptionRow>
              {accounts.map((account) => (
                <OptionRow
                  key={account.id}
                  muted={account.archived}
                  selected={filters.accountId === account.id}
                  onSelect={() => apply({ accountId: account.id })}
                >
                  {account.name}
                  {account.archived ? " · в архіві" : null}
                </OptionRow>
              ))}
            </ul>
          ) : null}

          {sheet === "category" ? (
            <div className="flex flex-col">
              <ul className="flex flex-col">
                <OptionRow
                  selected={filters.categoryId === undefined}
                  onSelect={() => apply({ categoryId: undefined })}
                >
                  Усі категорії
                </OptionRow>
              </ul>
              {categoryKinds.map((kind) => (
                <section key={kind} aria-label={kind === "expense" ? "Витрати" : "Доходи"}>
                  {categoryKinds.length > 1 ? (
                    <GroupHeading>{kind === "expense" ? "Витрати" : "Доходи"}</GroupHeading>
                  ) : null}
                  <ul className="flex flex-col">
                    {categories[kind].map((category) => (
                      <OptionRow
                        key={category.id}
                        muted={category.archived}
                        selected={filters.categoryId === category.id}
                        onSelect={() => apply({ categoryId: category.id })}
                      >
                        {historyCategoryLabel(category)}
                        {category.archived ? " · в архіві" : null}
                      </OptionRow>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </ResponsiveSheet>
    </div>
  );
}
