// Хеш пароля — argon2id (ADR 0003). Параметри за замовчуванням @node-rs/argon2 відповідають
// рекомендації OWASP: m = 19 МіБ, t = 2, p = 1. Параметри зберігаються в самому хеші (формат PHC),
// тож їх можна підвищити пізніше без міграції.
import { hash, verify } from "@node-rs/argon2";

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/** false і для невірного пароля, і для пошкодженого хешу — без винятків назовні. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
