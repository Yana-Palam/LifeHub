// Легка частина конфігурації Auth.js — без провайдерів і Prisma, тож її може імпортувати proxy.
// Повна конфігурація з Credentials — у ./auth.ts (ADR 0003).
import type { NextAuthConfig } from "next-auth";

export const LOGIN_PATH = "/login";

/** 30 днів від останньої активності (Auth.js оновлює cookie раз на добу), ADR 0003. */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const authConfig = {
  pages: { signIn: LOGIN_PATH },
  // Credentials в Auth.js працює лише з JWT-сесією: зашифрований JWT у cookie
  // httpOnly + SameSite=Lax, а на HTTPS ще й Secure (налаштування cookie Auth.js за замовчуванням).
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  providers: [],
  callbacks: {
    // `sub` у JWT — id користувача (Auth.js записує його під час входу).
    session({ session, token }) {
      if (token.sub && session.user) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
