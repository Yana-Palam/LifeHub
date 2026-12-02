// Типізовані доменні помилки (TECHNICAL_PLAN §5, §10). Сервіси кидають їх, Server Action
// перетворює на `ActionResult` (`toActionResult`). Повідомлення — українською, для користувача.

/** Помилки полів форми: назва поля → повідомлення (зазвичай одне). */
export type FieldErrors = Readonly<Record<string, readonly string[]>>;

export type DomainErrorCode = "validation" | "not_found" | "conflict" | "business_rule";

/** Ідентифікатор бізнес-правила з PRODUCT.md §10.1, наприклад `BR-15`. */
export type BusinessRuleId = `BR-${number}`;

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;
  readonly fieldErrors?: FieldErrors;
  readonly rule?: BusinessRuleId;

  protected constructor(
    message: string,
    options: { fieldErrors?: FieldErrors; rule?: BusinessRuleId } = {},
  ) {
    super(message);
    this.name = new.target.name;
    if (options.fieldErrors) this.fieldErrors = options.fieldErrors;
    if (options.rule) this.rule = options.rule;
  }
}

/** Некоректний ввід: помилки конкретних полів форми. */
export class ValidationError extends DomainError {
  readonly code = "validation";
  declare readonly fieldErrors: FieldErrors;

  constructor(fieldErrors: FieldErrors, message = "Перевірте правильність заповнення полів") {
    super(message, { fieldErrors });
  }
}

/** Запис не існує (або вже видалений). */
export class NotFoundError extends DomainError {
  readonly code = "not_found";

  constructor(message = "Запис не знайдено") {
    super(message);
  }
}

/**
 * Дія суперечить наявним даним: дубль назви, видалення пов'язаної сутності (BR-15) тощо.
 * `fieldErrors` — якщо конфлікт стосується конкретного поля форми.
 */
export class ConflictError extends DomainError {
  readonly code = "conflict";

  constructor(message: string, options: { fieldErrors?: FieldErrors; rule?: BusinessRuleId } = {}) {
    super(message, options);
  }
}

/** Порушення бізнес-правила з PRODUCT.md §10.1 (наприклад, BR-14). */
export class BusinessRuleError extends DomainError {
  readonly code = "business_rule";
  declare readonly rule: BusinessRuleId;

  constructor(rule: BusinessRuleId, message: string, fieldErrors?: FieldErrors) {
    super(message, { rule, fieldErrors });
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
