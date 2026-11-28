// Сид LifeHub (TECHNICAL_PLAN §7.4) — ідемпотентний, запуск: `npm run db:seed`.
// День 5: початковий користувач з AUTH_USER_EMAIL / AUTH_USER_PASSWORD.
// Категорії й інші довідники додаються сюди у відповідних задачах roadmap (день 8+).
import "dotenv/config";

import { seedUser } from "../src/shared/auth/seed-user";
import { db } from "../src/shared/db";

const USER_MESSAGES = {
  created: "Користувача створено.",
  "password-updated": "Пароль користувача оновлено.",
  unchanged: "Користувач уже існує, змін немає.",
} as const;

async function main() {
  const result = await seedUser(db, {
    email: process.env.AUTH_USER_EMAIL,
    password: process.env.AUTH_USER_PASSWORD,
  });
  console.log(`[seed] ${USER_MESSAGES[result]}`);
}

main()
  .catch((error: unknown) => {
    console.error(`[seed] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
