// Розпізнавання порушень обмежень БД у помилках Prisma (TECHNICAL_PLAN §10: БД — остання
// лінія захисту; сервіси перетворюють ці помилки на доменні). Prisma 7 з адаптером pg кладе
// деталі в `meta.driverAdapterError.cause` (`originalCode` — SQLSTATE, `constraint.index`).
import { Prisma } from "@/generated/prisma/client";

/** Порушення унікальності (P2002, SQLSTATE 23505). */
const UNIQUE_VIOLATION = "P2002";
/** Порушення зовнішнього ключа: немає батька (23503) або RESTRICT при видаленні (23001). */
const FOREIGN_KEY_VIOLATION = "P2003";
/** Запис для update/delete не знайдено. */
const RECORD_NOT_FOUND = "P2025";

function knownError(error: unknown, code: string): Prisma.PrismaClientKnownRequestError | null {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
    ? error
    : null;
}

/** Назва обмеження/індексу з помилки адаптера, якщо Prisma її передала. */
function constraintName(error: Prisma.PrismaClientKnownRequestError): string | undefined {
  const cause = (error.meta?.driverAdapterError as { cause?: unknown } | undefined)?.cause;
  const constraint = (cause as { constraint?: unknown } | undefined)?.constraint;
  const index = (constraint as { index?: unknown } | undefined)?.index;
  return typeof index === "string" ? index : undefined;
}

function matches(error: Prisma.PrismaClientKnownRequestError, constraint?: string): boolean {
  if (constraint === undefined) return true;
  return constraintName(error) === constraint || error.message.includes(`\`${constraint}\``);
}

/** Чи порушено унікальність (за потреби — саме обмеження/індекс `constraint`). */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const known = knownError(error, UNIQUE_VIOLATION);
  return known !== null && matches(known, constraint);
}

/** Чи порушено зовнішній ключ (зокрема RESTRICT під час видалення, BR-15). */
export function isForeignKeyViolation(error: unknown, constraint?: string): boolean {
  const known = knownError(error, FOREIGN_KEY_VIOLATION);
  return known !== null && matches(known, constraint);
}

/** Чи update/delete не знайшов запису. */
export function isRecordNotFound(error: unknown): boolean {
  return knownError(error, RECORD_NOT_FOUND) !== null;
}

/** SQLSTATE `check_violation`: CHECK-обмеження або `RAISE EXCEPTION … USING ERRCODE` тригера. */
const CHECK_VIOLATION_SQLSTATE = "23514";

/**
 * Чи порушено CHECK-обмеження чи тригер, що повідомляє `check_violation` (SQLSTATE 23514), з
 * текстом, який містить один із `messages`. Адаптер pg не передає назву обмеження для помилок
 * тригерів — лише SQLSTATE і повідомлення в `meta.driverAdapterError.cause` (Prisma 7, P2039),
 * тож тригер розпізнається за текстом його `RAISE EXCEPTION` (TECHNICAL_PLAN §7.3).
 */
export function isCheckViolation(error: unknown, messages: readonly string[]): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const cause = (error.meta?.driverAdapterError as { cause?: unknown } | undefined)?.cause as
    { originalCode?: unknown; originalMessage?: unknown } | undefined;
  if (cause?.originalCode !== CHECK_VIOLATION_SQLSTATE) return false;
  const message = typeof cause.originalMessage === "string" ? cause.originalMessage : "";
  return messages.some((text) => message.includes(text));
}
