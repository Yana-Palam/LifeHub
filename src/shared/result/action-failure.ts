// Збій Server Action, який дістався клієнта винятком, а не `ActionResult` (TECHNICAL_PLAN §10):
// обрив мережі, помилка сервера, втрачена сесія, нова версія застосунку. Форма чи панель ловить
// виняток, показує повідомлення українською й лишає введене; технічні деталі — лише в журналі
// сервера. Чистий модуль без залежностей: ним користуються й клієнт, і proxy.

/**
 * Тіло відповіді 401 proxy на Server Action без сесії. Клієнт Next.js перетворює відповідь ≥ 400 з
 * `content-type: text/plain` на `Error` з цим текстом — так форма відрізняє втрачену сесію від збою.
 * Поведінку Next.js закріплює e2e-тест (tests/e2e/errors.spec.ts).
 */
export const SESSION_REQUIRED_MESSAGE = "LIFEHUB_SESSION_REQUIRED";

export type ActionFailureKind =
  /** Сесії немає: потрібно увійти знову. */
  | "session"
  /** На сервері вже інша версія застосунку — дії з таким id немає. */
  | "outdated"
  /** Браузер без мережі (запит міг і дійти, якщо зв'язок зник після надсилання). */
  | "offline"
  /** Дія на сервері кинула виняток (Next.js передає `digest`). */
  | "server"
  /** Відповіді немає або вона не від дії: чи виконалась дія, невідомо. */
  | "no_response";

export type ActionFailure = { kind: ActionFailureKind; message: string };

export type ActionFailureMessages = Readonly<Record<ActionFailureKind, string>>;

/** Дія без форми (архівування, видалення тощо) — повідомлення для toast. */
export const ACTION_FAILURE_MESSAGES: ActionFailureMessages = {
  session: "Сесію завершено. Увійдіть знову.",
  outdated: "Застосунок оновлено. Оновіть сторінку.",
  offline: "Немає з'єднання з інтернетом. Спробуйте, коли з'єднання відновиться.",
  server: "Не вдалося зберегти, дані не змінено. Спробуйте ще раз.",
  // Дію, можливо, виконано; повтор безпечний і показує справжній стан.
  no_response: "Не вдалося отримати відповідь сервера. Спробуйте ще раз.",
};

/** Збереження форми: введене лишається у відкритій формі. */
export const FORM_FAILURE_MESSAGES: ActionFailureMessages = {
  ...ACTION_FAILURE_MESSAGES,
  session: "Сесію завершено. Увійдіть знову — введене у формі збережено.",
  offline:
    "Немає з'єднання з інтернетом. Введене збережено у формі — спробуйте, коли з'єднання відновиться.",
};

/** Дія з одним текстом «не вдалося, повторіть» для збою сервера й втраченої відповіді. */
export function withRetryMessage(
  base: ActionFailureMessages,
  message: string,
): ActionFailureMessages {
  return { ...base, server: message, no_response: message };
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/**
 * Вид збою і повідомлення. `null` — це не збій, а `redirect()` дії (guard відправив на /login або
 * вхід успішний): Next.js уже виконує перехід, показувати нічого не треба.
 */
export function describeActionFailure(
  error: unknown,
  messages: ActionFailureMessages = ACTION_FAILURE_MESSAGES,
  online: boolean = isOnline(),
): ActionFailure | null {
  const digest = (error as { digest?: unknown } | null | undefined)?.digest;
  if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) return null;
  const kind = failureKind(error, typeof digest === "string", online);
  return { kind, message: messages[kind] };
}

function failureKind(error: unknown, hasDigest: boolean, online: boolean): ActionFailureKind {
  if (error instanceof Error) {
    if (error.message === SESSION_REQUIRED_MESSAGE) return "session";
    if (error.name === "UnrecognizedActionError") return "outdated";
  }
  if (hasDigest) return "server";
  return online ? "no_response" : "offline";
}
