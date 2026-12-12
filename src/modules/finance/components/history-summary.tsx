import { cn } from "@/shared/lib/utils";
import { formatUah, negate, type Kopecks } from "@/shared/money";

import type { TransactionType } from "../domain/transaction";
import type { HistorySummary } from "../domain/transaction-history";

/** Картка підсумку: підпис і сума зі знаком і кольором типу (DESIGN.md §1: колір не єдиний сигнал). */
function SummaryCard({ kind, amount }: { kind: "income" | "expense"; amount: Kopecks }) {
  const income = kind === "income";
  // Нуль — без знака, як підсумок дня в історії.
  const text =
    amount > 0 ? (income ? `+${formatUah(amount)}` : formatUah(negate(amount))) : formatUah(amount);
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl bg-card p-3 text-card-foreground shadow-card dark:border">
      <span className="text-xs/4 font-bold text-muted-foreground">
        {income ? "Доходи" : "Витрати"}
      </span>
      <span
        className={cn(
          "truncate text-[17px]/6 font-extrabold tabular-nums",
          income ? "text-income" : "text-expense",
        )}
      >
        {text}
      </span>
    </div>
  );
}

/**
 * Доходи й витрати всіх операцій, що пройшли фільтри (макет Transactions; roadmap день 20), —
 * не лише завантаженої сторінки. Перекази не враховуються (BR-2): з фільтром «Перекази» картки не
 * показуються, з «Доходи» / «Витрати» — лише відповідна.
 */
export function HistorySummaryCards({
  summary,
  type,
}: {
  summary: HistorySummary;
  type: TransactionType | undefined;
}) {
  if (type === "transfer") return null;
  const kinds = type ? [type] : (["income", "expense"] as const);
  return (
    <section
      aria-label="Підсумок за фільтрами"
      className={cn("grid gap-2", kinds.length > 1 ? "grid-cols-2" : "grid-cols-1")}
    >
      {kinds.map((kind) => (
        <SummaryCard key={kind} kind={kind} amount={summary[kind]} />
      ))}
    </section>
  );
}
