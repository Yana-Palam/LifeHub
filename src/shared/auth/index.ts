// Публічний API автентифікації (TECHNICAL_PLAN §3.1, §8; ADR 0003). Лише серверний код.
// Server Actions входу/виходу клієнтські компоненти імпортують з "@/shared/auth/actions".
export { auth, handlers } from "./auth";
export { LOGIN_PATH } from "./config";
export { getCurrentUser, requireUser, type CurrentUser } from "./guard";
