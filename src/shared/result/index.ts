// Публічний API результатів і доменних помилок (TECHNICAL_PLAN §5, §10). Без залежностей від
// сервера — можна імпортувати й у клієнтських компонентах (тип ActionResult для форм).
export {
  fail,
  ok,
  runAction,
  toActionResult,
  type ActionError,
  type ActionResult,
} from "./action-result";
export {
  BusinessRuleError,
  ConflictError,
  DomainError,
  isDomainError,
  NotFoundError,
  ValidationError,
  type BusinessRuleId,
  type DomainErrorCode,
  type FieldErrors,
} from "./errors";
export { FORM_ERROR_KEY, fieldErrorsFromZod, parseOrThrow, validationErrorFromZod } from "./zod";
