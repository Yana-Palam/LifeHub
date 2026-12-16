// Очищення помилок БД перед журналом (TECHNICAL_PLAN §10: суми й описи не логуються). Next.js друкує
// недоменну помилку дії цілком, а PostgreSQL у `detail` порушення обмеження кладе весь рядок
// таблиці («Failing row contains (…)»), а Prisma в помилці валідації — усі аргументи запиту (за
// будь-якого `errorFormat`). Код, назва обмеження й стек лишаються. Текст помилки
// PostgreSQL про хибне значення (22003, 22P02) не чистимо: межі й формат раніше перевіряє Zod.

const REDACTED = "[приховано]";
/** meta → driverAdapterError → cause → cause pg: із запасом. */
const MAX_DEPTH = 8;

/** Блок аргументів запиту в тексті `PrismaClientValidationError`: від рядка «{» до рядка «}». */
const QUERY_ARGUMENTS = /\n\{\n[\s\S]*\n\}/;

/** Прибирає значення даних з помилки та вкладених у неї помилок. Змінює й повертає той самий об'єкт. */
export function redactErrorDetails<T>(error: T): T {
  redact(error, MAX_DEPTH, new Set());
  return error;
}

function redact(value: unknown, depth: number, seen: Set<object>): void {
  if (typeof value !== "object" || value === null || depth === 0 || seen.has(value)) return;
  seen.add(value);
  if (value instanceof Error && value.name === "PrismaClientValidationError") {
    const stack = value.stack?.replace(QUERY_ARGUMENTS, `\n${REDACTED}`);
    value.message = value.message.replace(QUERY_ARGUMENTS, `\n${REDACTED}`);
    value.stack = stack;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    // Гетери не чіпаємо: виклик може мати побічний ефект.
    if (!descriptor || !("value" in descriptor)) continue;
    if (key === "detail" && typeof descriptor.value === "string") {
      if (descriptor.configurable) {
        Object.defineProperty(value, key, { ...descriptor, value: REDACTED });
      } else if (descriptor.writable) Reflect.set(value, key, REDACTED);
    } else redact(descriptor.value, depth - 1, seen);
  }
}
