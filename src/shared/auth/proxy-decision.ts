// Рішення proxy (src/proxy.ts) як чиста функція — щоб правила доступу покривались unit-тестами.
import { LOGIN_PATH } from "./config";

export type ProxyDecision =
  | { type: "next" }
  | { type: "redirect"; location: string }
  | { type: "unauthorized" }
  /** Server Action без сесії: 401, який форма показує як «Сесію завершено». */
  | { type: "session-required" };

function isLoginPath(pathname: string): boolean {
  return pathname === LOGIN_PATH || pathname.startsWith(`${LOGIN_PATH}/`);
}

export function decideProxy(request: {
  pathname: string;
  search: string;
  signedIn: boolean;
  /** Запит Server Action (POST із заголовком `Next-Action`). */
  serverAction?: boolean;
}): ProxyDecision {
  const { pathname, search, signedIn, serverAction = false } = request;

  // Ендпоінти Auth.js (сесія, CSRF, вхід, вихід) обробляє сам Auth.js.
  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) return { type: "next" };

  // Сторінка входу доступна завжди. Чи вже є дійсна сесія, вирішує сама сторінка через guard
  // (з перевіркою користувача в БД): proxy бачить лише cookie, і редірект «з сесією → на /»
  // для сесії видаленого користувача дав би нескінченний цикл з guard'ом layout.
  if (isLoginPath(pathname)) return { type: "next" };

  if (signedIn) return { type: "next" };

  // API без сесії — 401, а не HTML-сторінка входу.
  if (pathname === "/api" || pathname.startsWith("/api/")) return { type: "unauthorized" };

  // Редірект тут fetch дії пройшов би сам і отримав би не відповідь дії, а сторінку входу: форма
  // показала б збій сервера замість втраченої сесії, і повтор ніколи б не допоміг.
  if (serverAction) return { type: "session-required" };

  if (pathname === "/") return { type: "redirect", location: LOGIN_PATH };
  const params = new URLSearchParams({ from: `${pathname}${search}` });
  return { type: "redirect", location: `${LOGIN_PATH}?${params.toString()}` };
}
