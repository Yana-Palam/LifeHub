# LifeHub

> Your Life. Your Money. One Place.

Персональний вебзастосунок для фінансів, бюджетів, цілей, покупок, планування меню, запасів продуктів і подорожей.

- Продукт і правила — [docs/PRODUCT.md](docs/PRODUCT.md), межі MVP — [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md)
- Архітектура — [docs/TECHNICAL_PLAN.md](docs/TECHNICAL_PLAN.md), дизайн — [docs/DESIGN.md](docs/DESIGN.md)
- План розробки — [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- Правила для AI-агентів — [AGENTS.md](AGENTS.md)

## Вимоги

- Node.js 22.12 або новіший (потрібно для Vitest 5; перевірено на Node 24)
- npm
- База даних PostgreSQL — проєкт [Neon](https://neon.tech) з гілками `dev` і `test` ([ADR 0002](docs/decisions/0002-neon-dev-database.md)); підійде й будь-який інший PostgreSQL

## Початок роботи

1. Скопіюйте `.env.example` у `.env` і заповніть:
   - `DATABASE_URL` — рядок підключення гілки Neon `dev`;
   - `TEST_DATABASE_URL` — рядок гілки `test` (для integration-тестів);
   - `AUTH_SECRET` — випадковий секрет сесії (команда для генерації — у `.env.example`);
   - `AUTH_USER_EMAIL`, `AUTH_USER_PASSWORD` — email і пароль (≥ 12 символів) єдиного користувача.

   У Neon: **Connect** → виберіть гілку → вимкніть **Connection pooling** (у хості не має бути `-pooler`) → скопіюйте рядок і замініть у ньому `sslmode=require` на `sslmode=verify-full`. Рядки підключення — секрет: лише в `.env`, ніколи в коді чи комітах.

2. Встановіть залежності (Prisma Client згенерується автоматично), застосуйте міграції і створіть користувача та стартові категорії:

   ```bash
   npm ci
   npm run db:deploy
   npm run db:seed
   ```

   Сид ідемпотентний: повторний запуск нічого не дублює (стартові категорії додаються лише в порожню таблицю — перейменовані чи заархівовані не повертаються), а змінений `AUTH_USER_PASSWORD` оновлює пароль. Реєстрації в застосунку немає ([ADR 0003](docs/decisions/0003-auth-credentials-argon2id.md)).

   Після кожного `git pull` (або злиття PR) знову виконайте `npm ci` і `npm run db:deploy`: нові задачі додають залежності й міграції. Помилка на кшталт `'playwright' is not recognized` означає, що `node_modules` застаріли.

   Якщо npm попереджає, що install-скрипти `prisma`, `@prisma/engines` і `esbuild` не дозволені (`allowScripts` у налаштуваннях npm), дозволяти їх не потрібно: Prisma Client генерує `postinstall` самого проєкту, а міграції, сид, тести й збірка з такими налаштуваннями перевірені з чистого клону (день 7). Якщо тести чи `npm run dev` друкують попередження node-postgres про `sslmode`, у рядку підключення в `.env` лишився `sslmode=require` — замініть на `sslmode=verify-full`.

3. Запустіть сервер розробки:

   ```bash
   npm run dev
   ```

Застосунок відкривається на http://localhost:3000 — без входу будь-яка сторінка веде на `/login`. Після 5 невдалих спроб за 15 хв вхід тимчасово блокується.

## Команди

| Команда | Що робить |
|---|---|
| `npm run dev` | Сервер розробки |
| `npm run build` | Продакшн-збірка |
| `npm run start` | Запуск продакшн-збірки (локально на http://localhost потрібна `AUTH_TRUST_HOST=true` у `.env`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Генерація типів маршрутів Next.js і перевірка TypeScript |
| `npm run format` | Форматування коду Prettier |
| `npm run format:check` | Перевірка форматування без змін |
| `npm run test` | Vitest: unit-тести (`src/**/*.test.ts`) і integration-тести (`tests/integration`, гілка `test`) |
| `npm run test:unit` | Лише unit-тести — без бази даних і `TEST_DATABASE_URL` |
| `npm run test:watch` | Vitest у режимі спостереження |
| `npm run test:e2e` | E2E-тести Playwright (Chromium, desktop 1280 px і телефон 375 px) на гілці `test` |
| `npm run db:generate` | Згенерувати Prisma Client у `src/generated/prisma` (також виконується після `npm ci`) |
| `npm run db:migrate -- --name <назва>` | Створити й застосувати нову міграцію після зміни `prisma/schema.prisma`; Prisma 7 після цього клієнт не генерує — далі `npm run db:generate` |
| `npm run db:deploy` | Застосувати наявні міграції (без створення нових) |
| `npm run db:seed` | Створити/оновити єдиного користувача з `AUTH_USER_EMAIL` / `AUTH_USER_PASSWORD` і додати стартові категорії доходів і витрат, якщо категорій ще немає (ідемпотентно) |
| `npm run db:status` | Стан міграцій у базі |
| `npm run db:reset` | **Стерти всі дані** і застосувати міграції з нуля — лише для гілок `dev`/`test` |
| `npm run db:studio` | Prisma Studio — перегляд даних у браузері |

Команди `db:*` працюють з базою з `DATABASE_URL` (гілка `dev`); `TEST_DATABASE_URL` використовують лише integration-тести: перед запуском до гілки `test` застосовуються міграції, а перед кожним тестом її таблиці очищаються. Схема змінюється лише новою міграцією; застосовані міграції не редагуються.

## Перевірка перед комітом

`AGENTS.md` («Тестування») вимагає перед завершенням задачі `lint`, `typecheck`, `test` і `test:e2e`, якщо зачеплено сценарій. Додатково перед комітом і PR запускаємо `format:check` і `build` — повний набір:

```bash
npm run lint
npm run typecheck
npm run format:check
npm run test
npm run test:e2e
npm run build
```

`test` і `test:e2e` працюють з гілкою `test` — запускайте їх по черзі, не одночасно (див. нижче).

Для Claude Code сервер розробки описано в `.claude/launch.json` (`lifehub-dev`, порт 3000).

## E2E-тести

Перед першим запуском один раз встановіть браузер Playwright (Chromium, ~150 МБ):

```bash
npx playwright install chromium
```

`npm run test:e2e` сам запускає `next dev` на порту 3100 з `DATABASE_URL` = `TEST_DATABASE_URL` (гілка `test`, база розробки не зачіпається). Перед тестами `tests/e2e/global-setup.ts` застосовує міграції, очищає гілку `test` і створює користувача `e2e@lifehub.test` з випадковим паролем, згенерованим на цей прогін.

Потрібні змінні в `.env`: `TEST_DATABASE_URL` і `AUTH_SECRET` (а також `DATABASE_URL` — для перевірки, що `test` і `dev` — різні бази). Окремих змінних для e2e немає. Без `TEST_DATABASE_URL` Playwright не завантажить навіть конфігурацію (`--list`, розширення VS Code) — це свідомий захист.

Звіт про невдалі тести — `npx playwright show-report`. Звіт і trace (`playwright-report/`, `test-results/`) містять одноразовий пароль тестового користувача — не публікуйте їх.

- Не запускайте `npm run test` (integration) і `npm run test:e2e` одночасно: обидва очищають гілку `test`.
- Next.js не дозволяє два `next dev` в одній папці: якщо у цій папці вже працює `npm run dev`, зупиніть його перед `test:e2e`. Якщо після аварійного прогону порт 3100 зайнятий, зупиніть процес, що лишився.
