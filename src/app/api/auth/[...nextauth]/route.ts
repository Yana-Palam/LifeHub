// Route Handler Auth.js (сесія, CSRF, вихід). Перевірку сесії виконує сам Auth.js.
import { handlers } from "@/shared/auth";

export const { GET, POST } = handlers;
