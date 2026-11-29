import { LOGIN_PATH } from "./config";

/**
 * Куди повернути користувача після входу (`?from=`). Дозволено лише внутрішній шлях:
 * `/…`, але не `//host` і не `/\host` (браузер трактує їх як інший сайт) — захист від open redirect.
 */
export function safeRedirectPath(value: unknown): string {
  if (typeof value !== "string") return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  if (
    value === LOGIN_PATH ||
    value.startsWith(`${LOGIN_PATH}?`) ||
    value.startsWith(`${LOGIN_PATH}/`)
  ) {
    return "/";
  }
  return value;
}
