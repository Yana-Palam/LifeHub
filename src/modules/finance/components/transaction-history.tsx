"use client";

import { ArrowLeftRight, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { formatDate, formatDayHeading, type IsoDate } from "@/shared/dates";
import { cn } from "@/shared/lib/utils";
import { formatUah, type Kopecks } from "@/shared/money";
import {
  ACTION_FAILURE_MESSAGES,
  describeActionFailure,
  withRetryMessage,
  type ActionFailure,
} from "@/shared/result";
import { Button } from "@/shared/ui/button";
import { FailureText } from "@/shared/ui/form-error-message";
import { ResponsiveSheet } from "@/shared/ui/responsive-sheet";

import { loadTransactionHistoryAction } from "../actions/transactions";
import {
  appendHistoryItems,
  groupHistoryByDate,
  hasActiveFilters,
  signedHistoryAmount,
  type HistoryFilters,
  type HistoryItem,
  type HistoryPage,
} from "../domain/transaction-history";
import { categoryAvatarClass } from "./category-color";
import { EditTransactionPanel } from "./edit-transaction-panel";

const LOAD_ERROR_MESSAGE = "Не вдалося завантажити операції.";
const LOAD_FAILURE_MESSAGES = withRetryMessage(ACTION_FAILURE_MESSAGES, LOAD_ERROR_MESSAGE);

/** Сума зі знаком для показу: `+1 234,56 ₴`, `−350,00 ₴`; нуль і переказ — без знака. */
function signed(value: Kopecks, withPlus: boolean): string {
  return withPlus && value > 0 ? `+${formatUah(value)}` : formatUah(value);
}

const AMOUNT_COLOR = {
  income: "text-income",
  expense: "text-expense",
  transfer: "text-transfer",
} as const;

/** Категорія для підпису: підкатегорія — «Батько › Назва» (PRODUCT Q16). */
function categoryLabel(category: NonNullable<HistoryItem["category"]>): string {
  return category.parentName ? `${category.parentName} › ${category.name}` : category.name;
}

const TYPE_NAMES = { income: "Дохід", expense: "Витрата", transfer: "Переказ" } as const;

/** Підпис панелі редагування: що в ній можна змінити. */
const EDIT_DESCRIPTIONS = {
  income: "Сума, категорія, рахунок, дата й опис",
  expense: "Сума, категорія, рахунок, дата й опис",
  transfer: "Сума, рахунки, дата й опис",
} as const;

/**
 * Рядок історії — кнопка, що відкриває редагування (дні 17, 19, USER_FLOWS §4). Переказ —
 * «Переказ · Звідки → Куди», сума без знака кольором переказу (BR-2: не дохід і не витрата).
 */
function HistoryRow({ item, onOpen }: { item: HistoryItem; onOpen: (item: HistoryItem) => void }) {
  const isTransfer = item.type === "transfer";
  const title =
    item.description ?? (isTransfer ? "Переказ" : (item.category?.name ?? "Без категорії"));
  const meta = isTransfer
    ? `Переказ · ${item.account.name} → ${item.toAccount?.name ?? "?"}`
    : `${item.category ? categoryLabel(item.category) : "Без категорії"} · ${item.account.name}`;
  // Колір — за батьківською категорією, як крапка чипа у формі операції.
  const colorId = item.category?.parentId ?? item.category?.id ?? item.account.id;
  const amountText = signed(signedHistoryAmount(item), item.type === "income");
  const content = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold",
          isTransfer ? "bg-transfer/15 text-transfer" : categoryAvatarClass(colorId),
        )}
      >
        {isTransfer ? (
          <ArrowLeftRight className="size-5" />
        ) : (
          (item.category?.name.charAt(0).toUpperCase() ?? "?")
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base/[22px] font-bold">{title}</span>
        <span className="truncate text-[13px]/[18px] font-medium text-muted-foreground">
          {meta}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-base/[22px] font-extrabold whitespace-nowrap tabular-nums",
          AMOUNT_COLOR[item.type],
        )}
      >
        {amountText}
      </span>
    </>
  );
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      // Повна мітка для скрінрідера: тип, сума, назва, підпис і дата — як видно в рядку.
      aria-label={`${TYPE_NAMES[item.type]} ${amountText}, ${title}, ${meta}, ${formatDate(item.date)}`}
      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-(--dur-fast) hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset"
    >
      {content}
    </button>
  );
}

/**
 * Історія операцій (FIN-6, roadmap день 16; DESIGN.md §7): групи за днями з підсумком дня,
 * від нових до старих. Перша сторінка — з сервера; наступні довантажуються курсором, коли кінець
 * списку видно на екрані, або кнопкою «Показати ще» — з тими самими фільтрами (день 20). Після нової
 * операції чи зміни фільтрів сервер перерендерює сторінку — список починається з нової першої
 * сторінки.
 */
export function TransactionHistory({
  initialPage,
  filters,
  today,
}: {
  initialPage: HistoryPage;
  /** Фільтри, з якими сервер віддав першу сторінку, — для наступних сторінок (день 20). */
  filters: HistoryFilters;
  /** Сьогодні за Києвом — з сервера, щоб заголовки днів збігались під час гідрації. */
  today: IsoDate;
}) {
  const [base, setBase] = useState(initialPage);
  const [items, setItems] = useState(initialPage.items);
  const [dayTotals, setDayTotals] = useState(initialPage.dayTotals);
  const [nextCursor, setNextCursor] = useState(initialPage.nextCursor);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  /** Чому не завантажилась наступна сторінка (при `status === "error"`). */
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const loadingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  /** Поточна перша сторінка — щоб відкинути відповідь, що прийшла вже після скидання списку. */
  const baseRef = useRef(initialPage);
  /** Операція в панелі редагування; окремий прапорець — щоб вміст жив під час анімації закриття. */
  const [editing, setEditing] = useState<Pick<HistoryItem, "id" | "type"> | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Нова перша сторінка з сервера (після збереження операції) — починаємо список спочатку.
  if (base !== initialPage) {
    setBase(initialPage);
    setItems(initialPage.items);
    setDayTotals(initialPage.dayTotals);
    setNextCursor(initialPage.nextCursor);
    setStatus("idle");
  }

  useEffect(() => {
    baseRef.current = base;
    // Запит до скидання ще може йти — його відповідь відкинеться, а нові підвантаження не чекають.
    loadingRef.current = false;
  }, [base]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingRef.current) return;
    loadingRef.current = true;
    const startedFor = base;
    setStatus("loading");
    try {
      const result = await loadTransactionHistoryAction(nextCursor, filters);
      // Поки йшов запит, список почався спочатку: курсор старий — продовження відкидаємо,
      // інакше рядок між новою першою сторінкою й цією відповіддю зник би.
      if (baseRef.current !== startedFor) return;
      if (!result.ok) {
        setFailure({ kind: "server", message: LOAD_ERROR_MESSAGE });
        setStatus("error");
        return;
      }
      setItems((current) => appendHistoryItems(current, result.data.items));
      setDayTotals((current) => ({ ...current, ...result.data.dayTotals }));
      setNextCursor(result.data.nextCursor);
      setStatus("idle");
    } catch (error) {
      if (baseRef.current !== startedFor) return;
      setFailure(describeActionFailure(error, LOAD_FAILURE_MESSAGES));
      setStatus("error");
    } finally {
      loadingRef.current = false;
    }
  }, [base, filters, nextCursor]);

  // Автопідвантаження: кінець списку з'явився на екрані (із запасом 400 px).
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !nextCursor || status !== "idle") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, nextCursor, status]);

  const groups = groupHistoryByDate(items);

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const total = dayTotals[group.date];
        const headingId = `day-${group.date}`;
        return (
          <section key={group.date} aria-labelledby={headingId} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 px-1 text-[13px]/[18px] font-semibold text-muted-foreground">
              <h2 id={headingId} className="flex min-w-0 flex-wrap items-center gap-x-2">
                <span className="truncate">{formatDayHeading(group.date, today)}</span>
                {group.date > today ? (
                  // Майбутня дата (PRODUCT Q11, USER_FLOWS §1) — позначка, не лише колір.
                  <span className="rounded-full bg-warning-soft px-2 text-xs/5 font-semibold text-warning">
                    Запланована дата
                  </span>
                ) : null}
              </h2>
              {/* З фільтром «Перекази» підсумок дня завжди 0 (BR-2) — не показуємо. */}
              {total !== undefined && filters.type !== "transfer" ? (
                <span className="shrink-0 tabular-nums">
                  <span className="sr-only">Підсумок дня: </span>
                  {signed(total, true)}
                </span>
              ) : null}
            </div>
            <ul className="overflow-hidden rounded-card bg-card text-card-foreground shadow-card dark:border">
              {group.items.map((item) => (
                <li key={item.id} className="border-b last:border-b-0">
                  <HistoryRow
                    item={item}
                    onOpen={(opened) => {
                      setEditing({ id: opened.id, type: opened.type });
                      setEditOpen(true);
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {nextCursor ? (
        <div ref={sentinelRef} className="flex flex-col items-center gap-2">
          {/* Оголошується лише помилка, а не кожна зміна тексту кнопки під час автопідвантаження. */}
          <p
            role="status"
            className="text-[13px]/[18px] font-semibold text-destructive empty:hidden"
          >
            {status === "error" && failure ? <FailureText {...failure} /> : null}
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={status === "loading"}
            onClick={() => void loadMore()}
            className="pressable rounded-full font-bold"
          >
            {status === "loading" ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Завантажуємо…
              </>
            ) : status === "error" ? (
              "Спробувати ще раз"
            ) : (
              "Показати ще"
            )}
          </Button>
        </div>
      ) : (
        <p className="text-center text-[13px]/[18px] font-semibold text-muted-foreground">
          {hasActiveFilters(filters) ? "Це всі знайдені операції" : "Це всі операції"}
        </p>
      )}

      <ResponsiveSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Редагування операції"
        description={EDIT_DESCRIPTIONS[editing?.type ?? "expense"]}
      >
        {editing ? (
          <EditTransactionPanel
            // Нове відкриття — свіжі дані й нова форма.
            key={editing.id}
            transactionId={editing.id}
            onDone={() => setEditOpen(false)}
          />
        ) : null}
      </ResponsiveSheet>
    </div>
  );
}
