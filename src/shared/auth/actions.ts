"use server";

// Server Actions входу й виходу. Клієнтські компоненти імпортують їх з цього файлу напряму
// (не через index.ts), щоб у клієнтський бандл не потрапили Auth.js і Prisma.
import { AuthError, CredentialsSignin } from "next-auth";

import { signIn, signOut } from "./auth";
import { LOGIN_PATH } from "./config";
import { requireUser } from "./guard";
import { loginErrorMessage } from "./login-error";
import { safeRedirectPath } from "./redirect-path";

export type LoginState = { error: string; email: string } | undefined;

function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Єдина Server Action без guard: вона й створює сесію. Захист від перебору — ліміт спроб
 * у провайдері Credentials (TECHNICAL_PLAN §8). Успіх — редірект на `from` або на головну.
 */
export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = formString(formData, "email");
  try {
    await signIn("credentials", {
      email,
      password: formString(formData, "password"),
      redirectTo: safeRedirectPath(formData.get("from")),
    });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      return { error: loginErrorMessage(error.code), email };
    }
    if (error instanceof AuthError) {
      return { error: "Не вдалося увійти. Спробуйте ще раз.", email };
    }
    // Редірект після успішного входу (NEXT_REDIRECT) і неочікувані помилки — далі.
    throw error;
  }
  return undefined;
}

export async function logoutAction(): Promise<void> {
  await requireUser();
  await signOut({ redirectTo: LOGIN_PATH });
}
