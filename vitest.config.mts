import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Два проєкти (TECHNICAL_PLAN §3.1, §7.4, §11):
// - unit — `*.test.ts` поруч із кодом, без БД;
// - integration — `tests/integration/**`, гілка Neon `test` (TEST_DATABASE_URL), міграції
//   застосовуються перед запуском, файли виконуються послідовно (спільна БД).
export default defineConfig({
  resolve: {
    // Той самий alias, що й `paths` у tsconfig.json.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          // next-auth імпортує "next/server" без розширення — Node ESM цього не резолвить;
          // інлайн пропускає пакет через резолвер Vite.
          server: { deps: { inline: ["next-auth"] } },
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          fileParallelism: false,
          // Neon: перший запит після «засинання» compute повільніший (ADR 0002).
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
