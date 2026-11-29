// Рядок підключення до тестової БД (гілка Neon `test`, ADR 0002) з перевіркою безпеки:
// integration-тести стирають дані, тому ніколи не працюють з базою з DATABASE_URL (`dev`).
import "dotenv/config";

/**
 * Початкове значення DATABASE_URL (база розробки) зберігається тут до того, як setup.ts
 * підмінить DATABASE_URL у процесі тестів, — тож перевірка працює й у повторних викликах.
 */
const ORIGINAL_URL_KEY = "LIFEHUB_ORIGINAL_DATABASE_URL";

export function getTestDatabaseUrl(): string {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error(
      "TEST_DATABASE_URL не задано — integration-тести потребують гілку Neon `test`. Див. .env.example.",
    );
  }
  process.env[ORIGINAL_URL_KEY] ??= process.env.DATABASE_URL ?? "";
  const devUrl = process.env[ORIGINAL_URL_KEY];
  if (devUrl && sameDatabase(devUrl, testUrl)) {
    throw new Error(
      "TEST_DATABASE_URL вказує на ту саму базу, що й DATABASE_URL. Integration-тести стирають дані — потрібна окрема гілка `test`.",
    );
  }
  return testUrl;
}

function sameDatabase(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    const left = new URL(a);
    const right = new URL(b);
    return left.host === right.host && left.pathname === right.pathname;
  } catch {
    return false;
  }
}
