// Один раз перед integration-тестами: застосувати міграції до гілки `test` (TECHNICAL_PLAN §7.4).
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

import { getTestDatabaseUrl } from "./test-database-url";

export default function setup() {
  const testUrl = getTestDatabaseUrl();
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    // DATABASE_URL підміняється лише для дочірнього процесу Prisma CLI.
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: "inherit",
  });
}
