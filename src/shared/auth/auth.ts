// Повна конфігурація Auth.js (ADR 0003): один користувач, Credentials (email + пароль).
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { db } from "@/shared/db";
import { redactErrorDetails } from "@/shared/result/redact";

import { authConfig } from "./config";
import { verifyCredentials } from "./credentials";

/** Код помилки потрапляє в URL/клієнт — тому лише загальне «invalid», без підказок. */
class InvalidCredentialsSignin extends CredentialsSignin {
  code = "invalid";
}

/** Код `locked:N` — N хвилин до розблокування (показується на сторінці входу). */
class TooManyAttemptsSignin extends CredentialsSignin {
  constructor(retryAfterMinutes: number) {
    super();
    this.code = `locked:${retryAfterMinutes}`;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const result = await verifyCredentials(db, credentials);
        if (result.ok) return result.user;
        if (result.reason === "locked") throw new TooManyAttemptsSignin(result.retryAfterMinutes);
        throw new InvalidCredentialsSignin();
      },
    }),
  ],
  logger: {
    // Невдалий вхід — очікувана подія: коротке попередження без email і стеку.
    error(error) {
      if (error instanceof CredentialsSignin) {
        console.warn(`[auth] невдала спроба входу (${error.code})`);
        return;
      }
      console.error(redactErrorDetails(error));
    },
  },
});
