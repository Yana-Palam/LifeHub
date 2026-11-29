// Тестовий користувач e2e існує лише в гілці `test`; пароль генерує global-setup.ts на кожен прогін.
export const E2E_USER_EMAIL = "e2e@lifehub.test";
export const E2E_EMAIL_ENV = "LIFEHUB_E2E_EMAIL";
export const E2E_PASSWORD_ENV = "LIFEHUB_E2E_PASSWORD";

export function e2eCredentials(): { email: string; password: string } {
  const email = process.env[E2E_EMAIL_ENV];
  const password = process.env[E2E_PASSWORD_ENV];
  if (!email || !password) {
    throw new Error("Облікові дані e2e не задано — запускайте через `npm run test:e2e`.");
  }
  return { email, password };
}
