// Сид LifeHub (TECHNICAL_PLAN §7.4) — ідемпотентний, запуск: `npm run db:seed`.
// День 5: початковий користувач з AUTH_USER_EMAIL / AUTH_USER_PASSWORD.
// День 8: стартові категорії доходів і витрат — лише в порожню таблицю Category.
// Інші довідники додаються сюди у відповідних задачах roadmap.
import "dotenv/config";

import { seedStarterCategories } from "../src/modules/finance";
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

  const categories = await seedStarterCategories(db);
  console.log(
    categories.status === "created"
      ? `[seed] Стартові категорії створено: ${categories.count}.`
      : `[seed] Категорії вже є (${categories.existing}) — стартовий набір не додавався.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(`[seed] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
