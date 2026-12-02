// Помилки Zod → помилки полів форми (TECHNICAL_PLAN §10). Ключ — шлях поля через крапку
// (`name`, `lines.0.amount`); помилки рівня всього об'єкта — під ключем `_form`.
import type { z } from "zod";

import { ValidationError, type FieldErrors } from "./errors";

export const FORM_ERROR_KEY = "_form";

export function fieldErrorsFromZod(error: z.ZodError): FieldErrors {
  const result: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : FORM_ERROR_KEY;
    const messages = (result[key] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return result;
}

export function validationErrorFromZod(error: z.ZodError): ValidationError {
  return new ValidationError(fieldErrorsFromZod(error));
}

/** `schema.safeParse` з доменною помилкою: успіх — розібрані дані, інакше `ValidationError`. */
export function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw validationErrorFromZod(parsed.error);
  return parsed.data;
}
