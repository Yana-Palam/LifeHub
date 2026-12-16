import { cn } from "@/shared/lib/utils";
import type { ActionFailure } from "@/shared/result";

/** Збій дії у вигляді `errors.root` — для `FormErrorMessage` поза React Hook Form. */
export function toFormError(failure: ActionFailure | null) {
  return failure ? { type: failure.kind, message: failure.message } : undefined;
}

/**
 * Текст збою дії. Для втраченої сесії — ще й посилання «Увійти» в новій вкладці: форма з введеним
 * лишається відкритою, після входу можна повернутися й повторити (TECHNICAL_PLAN §10).
 */
export function FailureText({ kind, message }: { kind?: string | number; message?: string }) {
  return (
    <>
      {message}
      {kind === "session" ? (
        <>
          {" "}
          {/* `after` — зона дотику 44 px без зміни висоти рядка. */}
          <a
            href="/login"
            target="_blank"
            rel="noopener"
            className="relative inline-block rounded-sm underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Увійти<span className="sr-only"> (нова вкладка)</span>
          </a>
        </>
      ) : null}
    </>
  );
}

/**
 * Помилка рівня форми над кнопкою збереження (DESIGN.md §6). `error` — `errors.root` React Hook
 * Form; `type` — вид збою (`ActionFailureKind`). Елемент є завжди, щоб скрінрідер оголосив текст.
 */
export function FormErrorMessage({
  error,
}: {
  error?: { type?: string | number; message?: string };
}) {
  return (
    <p
      role="alert"
      className={cn(
        "text-[13px]/[18px] font-semibold text-destructive",
        !error?.message && "sr-only",
      )}
    >
      <FailureText kind={error?.type} message={error?.message} />
    </p>
  );
}
