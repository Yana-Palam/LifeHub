// Транзакція — доменні типи без I/O (BR-1; TECHNICAL_PLAN §7.1). Модель — день 12, сервіс —
// дні 15–18; тут поки лише тип, потрібний для балансу (день 13).

/** Типи транзакції (BR-1). Збігаються з enum `TransactionType` у schema.prisma. */
export const TRANSACTION_TYPES = ["income", "expense", "transfer"] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];
