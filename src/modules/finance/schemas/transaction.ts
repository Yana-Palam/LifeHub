// Zod-схеми операції (TECHNICAL_PLAN §10) — одне джерело правил для форми (день 15) і сервера.
// Без серверних залежностей: можна імпортувати в клієнтському компоненті форми.
// Ввід форми — рядки; на виході — `Kopecks`, `IsoDate`, опис `string | null`.
import { z } from "zod";

import { parseIsoDate, type IsoDate } from "@/shared/dates";
import { parseUah, type Kopecks } from "@/shared/money";
import { NotFoundError } from "@/shared/result";

import { INCOME_EXPENSE_TYPES, TRANSACTION_DESCRIPTION_MAX_LENGTH } from "../domain/transaction";

export const TRANSACTION_MESSAGES = {
  typeRequired: "Оберіть тип операції",
  amountPositive: "Сума має бути більшою за 0",
  accountRequired: "Оберіть рахунок",
  categoryRequired: "Оберіть категорію",
  descriptionTooLong: `Не більше ${TRANSACTION_DESCRIPTION_MAX_LENGTH} символів`,
  invalidRequest: "Форма застаріла — закрийте її й спробуйте ще раз",
  notFound: "Операцію не знайдено — можливо, її вже видалено",
} as const;

/**
 * Сума в гривнях («1 234,56») → копійки через `parseUah` (BR-8). Лише > 0 (BR-12): нуль і
 * від'ємні не приймаються; ≤ 10 000 000 ₴ і не більше 2 знаків після коми — як у `parseUah`.
 */
export const transactionAmountSchema = z
  .string({ error: "Введіть суму" })
  .transform((value, context): Kopecks => {
    const parsed = parseUah(value);
    if (!parsed.ok) {
      context.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    if (parsed.value <= 0) {
      context.addIssue({ code: "custom", message: TRANSACTION_MESSAGES.amountPositive });
      return z.NEVER;
    }
    return parsed.value;
  });

/** Дата операції `YYYY-MM-DD` (Europe/Kyiv, A4) — обов'язкова; майбутня дозволена (Q11). */
export const transactionDateSchema = z
  .string({ error: "Вкажіть дату" })
  .transform((value, context): IsoDate => {
    const parsed = parseIsoDate(value);
    if (!parsed.ok) {
      context.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    return parsed.value;
  });

/**
 * Опис: пробільні символи по краях обрізаються, порожній рядок чи відсутнє поле — `null`
 * (БД приймає лише `NULL` або 1–500 символів, `Transaction_description_check`).
 */
export const transactionDescriptionSchema = z
  .string()
  .nullish()
  .transform((value) => {
    const text = value?.trim() ?? "";
    return text === "" ? null : text;
  })
  .refine(
    (value) => value === null || value.length <= TRANSACTION_DESCRIPTION_MAX_LENGTH,
    TRANSACTION_MESSAGES.descriptionTooLong,
  );

/**
 * Новий дохід або витрата (FIN-3, BR-12, BR-13). `clientRequestId` — UUID, який форма генерує
 * при відкритті й не змінює між повторами: повторне надсилання повертає вже створений запис.
 * Переказ (без категорії, два рахунки, BR-14) — окрема схема дня 18.
 */
export const transactionCreateSchema = z.object({
  type: z.enum(INCOME_EXPENSE_TYPES, { error: TRANSACTION_MESSAGES.typeRequired }),
  amount: transactionAmountSchema,
  date: transactionDateSchema,
  accountId: z.uuid({ error: TRANSACTION_MESSAGES.accountRequired }),
  categoryId: z.uuid({ error: TRANSACTION_MESSAGES.categoryRequired }),
  description: transactionDescriptionSchema,
  clientRequestId: z.uuid({ error: TRANSACTION_MESSAGES.invalidRequest }),
});

/** Значення полів форми (рядки). */
export type TransactionCreateFormValues = z.input<typeof transactionCreateSchema>;
/** Розібраний ввід, який приймає сервіс. */
export type TransactionCreateInput = z.output<typeof transactionCreateSchema>;

/**
 * Зміна доходу чи витрати (roadmap день 17, USER_FLOWS §4): ті самі поля, що й у новій операції,
 * але без типу (тип не змінюється — лише видалити й створити нову) і без ключа ідемпотентності
 * (повторне збереження тих самих значень нічого не дублює). Зайві поля (`type`) відкидаються.
 */
export const transactionUpdateSchema = transactionCreateSchema.omit({
  type: true,
  clientRequestId: true,
});

/** Значення полів форми редагування (рядки). */
export type TransactionUpdateFormValues = z.input<typeof transactionUpdateSchema>;
/** Розібраний ввід, який приймає `updateTransaction`. */
export type TransactionUpdateInput = z.output<typeof transactionUpdateSchema>;

/** Id операції з клієнта (редагування, видалення). */
export const transactionIdSchema = z.uuid({ error: TRANSACTION_MESSAGES.notFound });

/**
 * Id операції з клієнта чи викликача: некоректний — `NotFoundError` «Операцію не знайдено», як і
 * відсутній запис (а не помилка валідації, яку панель пропонувала б повторити).
 */
export function parseTransactionId(value: unknown): string {
  const parsed = transactionIdSchema.safeParse(value);
  if (!parsed.success) throw new NotFoundError(TRANSACTION_MESSAGES.notFound);
  return parsed.data;
}
