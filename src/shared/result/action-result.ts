// Результат Server Action (TECHNICAL_PLAN §5): клієнт отримує або дані, або помилку з кодом,
// повідомленням українською і, за потреби, помилками полів форми.
import {
  isDomainError,
  type BusinessRuleId,
  type DomainErrorCode,
  type FieldErrors,
} from "./errors";
import { redactErrorDetails } from "./redact";

export interface ActionError {
  code: DomainErrorCode;
  message: string;
  fieldErrors?: FieldErrors;
  /** Бізнес-правило, яке порушено (BR-…), якщо є. */
  rule?: BusinessRuleId;
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(error: ActionError): ActionResult<never> {
  return { ok: false, error };
}

/**
 * Перетворює доменну помилку на невдалий `ActionResult`. Будь-яку іншу помилку (збій БД,
 * баг, `redirect()` із guard) прокидає далі: її обробляє Next.js / error boundary
 * (TECHNICAL_PLAN §10) — технічні деталі не потрапляють у форму, а значення рядків БД — у журнал.
 */
export function toActionResult(error: unknown): ActionResult<never> {
  if (!isDomainError(error)) throw redactErrorDetails(error);
  const result: ActionError = { code: error.code, message: error.message };
  if (error.fieldErrors) result.fieldErrors = error.fieldErrors;
  if (error.rule) result.rule = error.rule;
  return fail(result);
}

/**
 * Виконує дію і загортає результат: успіх — `ok(data)`, доменна помилка — `fail(...)`,
 * інша помилка — прокидається. Для тіла Server Action після перевірки сесії й Zod.
 */
export async function runAction<T>(action: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await action());
  } catch (error) {
    return toActionResult(error);
  }
}
