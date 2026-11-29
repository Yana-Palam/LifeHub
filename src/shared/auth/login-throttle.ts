// Обмеження спроб входу (TECHNICAL_PLAN §8, ADR 0003): після 5 невдалих спроб за 15 хв
// вхід для цього email блокується, доки найстаріші невдачі не вийдуть за межі вікна.
// Чисті функції без I/O — рішення ухвалюється з переліку часів невдалих спроб.

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

export type LockoutStatus = { locked: false } | { locked: true; retryAfterMinutes: number };

/** Початок вікна, з якого рахуються невдалі спроби. */
export function lockoutWindowStart(now: Date): Date {
  return new Date(now.getTime() - LOCKOUT_WINDOW_MS);
}

/**
 * Чи заблоковано вхід, з огляду на часи невдалих спроб (порядок довільний, старі ігноруються).
 * Розблокування — коли у вікні лишиться менше MAX_FAILED_ATTEMPTS невдач.
 */
export function evaluateLockout(failedAt: readonly Date[], now: Date): LockoutStatus {
  const windowStart = lockoutWindowStart(now).getTime();
  const recent = failedAt
    .map((date) => date.getTime())
    .filter((time) => time > windowStart && time <= now.getTime())
    .sort((a, b) => a - b);

  if (recent.length < MAX_FAILED_ATTEMPTS) return { locked: false };

  // Має «вийти» стільки найстаріших невдач, щоб лишилось MAX_FAILED_ATTEMPTS − 1.
  const releasingAttempt = recent[recent.length - MAX_FAILED_ATTEMPTS];
  const unlockAt = releasingAttempt + LOCKOUT_WINDOW_MS;
  const retryAfterMinutes = Math.max(1, Math.ceil((unlockAt - now.getTime()) / 60_000));
  return { locked: true, retryAfterMinutes };
}

/** Ключ лічильника й пошуку користувача: email без пробілів по краях і в нижньому регістрі. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
