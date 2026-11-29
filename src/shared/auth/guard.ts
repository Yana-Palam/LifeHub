// Guard сесії (TECHNICAL_PLAN §5, §8): proxy — лише перший бар'єр, тому КОЖНА Server Action,
// Route Handler і захищений layout перевіряє сесію сам.
import { redirect } from "next/navigation";

import { db } from "@/shared/db";

import { auth } from "./auth";
import { LOGIN_PATH } from "./config";

export type CurrentUser = { id: string };

/**
 * Користувач поточної сесії або null. Для Route Handlers: null → відповідь 401.
 * JWT-сесію не можна відкликати на сервері, тому guard ще й перевіряє, що користувач
 * досі є в БД: сесія видаленого користувача (наприклад, після зміни email у сиді) не діє.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, select: { id: true } });
  return user ? { id: user.id } : null;
}

/** Для Server Actions, сторінок і layout: без сесії — редірект на /login (виконання зупиняється). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
}
