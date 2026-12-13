// Підсумки місяця (DSH-2, PRODUCT §10.2; roadmap день 22): доходи й витрати календарного місяця.
import type { DateRange } from "@/shared/dates";

import type { HistorySummary } from "./transaction-history";

/** Доходи й витрати місяця — без переказів (BR-2); похідні, не зберігаються. */
export interface MonthSummary extends HistorySummary {
  /** Календарний місяць: з 1-го по останній день включно. */
  month: DateRange;
}
