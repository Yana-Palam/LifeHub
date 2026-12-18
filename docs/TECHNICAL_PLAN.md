# LifeHub — Technical Plan

Статус: Documentation First, версія 1.0 від 2026-11-23.
Продуктові вимоги й бізнес-правила (BR-…) — у [PRODUCT.md](PRODUCT.md). Межі MVP — у [MVP_SCOPE.md](MVP_SCOPE.md).

Цей документ — технічний план, а не код. Повна Prisma-схема й реалізація створюються під час розробки за [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

---

## 1. Technology Stack

| Сфера | Технологія | Примітка |
|---|---|---|
| Framework | Next.js (App Router) + React | Next.js 16.4 + React 19.3 (з дня 1); Tailwind 4, Vitest 5 (Node ≥ 22.12) |
| Мова | TypeScript, `strict: true` | Без `any` у доменній логіці |
| Стилі | Tailwind CSS | |
| UI-компоненти | shadcn/ui (Radix) | Компоненти копіюються в `src/shared/ui` |
| Backend | Server Actions (мутації) + Route Handlers (експорт CSV, завантаження файлів, AI-стрімінг) | Окремого бекенду немає |
| БД | PostgreSQL | Розробка й тести — гілки Neon `dev`/`test` (ADR 0002) |
| ORM | Prisma 7 | Міграції через `prisma migrate`; конфігурація CLI — `prisma.config.ts`; підключення через `@prisma/adapter-pg` |
| Валідація | Zod | Спільні схеми для клієнта й сервера |
| Форми | React Hook Form + `@hookform/resolvers/zod` | З дня 10 (react-hook-form 7, @hookform/resolvers 7 — підтримує Zod 4) |
| Повідомлення (toast) | sonner (компонент shadcn/ui) | З дня 10; `Toaster` у `src/shared/ui/sonner.tsx` |
| Графіки | Recharts | Тільки клієнтські компоненти |
| Дати | date-fns + підтримка часових поясів (`@date-fns/tz`) | Пояс `Europe/Kyiv` |
| Decimal | `Prisma.Decimal` (decimal.js) | Тільки для кількостей інгредієнтів, не для грошей |
| Drag & drop меню | dnd-kit | Лише desktop; на телефоні — дія «Перенести» |
| Тести | Vitest (unit, integration), Playwright (e2e) | |
| Автентифікація | Auth.js v5 (Credentials, один користувач) + argon2id (`@node-rs/argon2`) | Див. §8, [ADR 0003](decisions/0003-auth-credentials-argon2id.md) |
| PWA | Web App Manifest + Service Worker (Serwist або власний SW) | P1, тиждень 16 |
| AI | Claude API (офіційний TypeScript SDK `@anthropic-ai/sdk`) | Опційно, P1 |
| Якість коду | ESLint, Prettier, `tsc --noEmit` | |

Явно **не** використовуємо: окремий NestJS/Express-бекенд, мікросервіси, Redis, черги, GraphQL, state-менеджери на кшталт Redux (достатньо серверних компонентів і локального стану), агентні фреймворки.

## 2. Architecture Overview

LifeHub — **modular monolith**: один Next.js-застосунок, одна БД, код поділений на функціональні модулі з чіткими межами.

```
Браузер (React, RSC + клієнтські компоненти)
        │  Server Actions / Route Handlers
        ▼
┌──────────────────────── Next.js server ────────────────────────┐
│  app/ (маршрути, сторінки)  →  modules/<module>/actions         │
│                                   │                             │
│                                   ▼                             │
│                     modules/<module>/services  (use cases)      │
│                         │                   │                   │
│                         ▼                   ▼                   │
│            modules/<module>/domain   modules/<module>/repository │
│            (чиста логіка, тести)     (Prisma, лише свій модуль)  │
└────────────────────────────────────────┬───────────────────────┘
                                          ▼
                                     PostgreSQL
```

Шари всередині модуля:

| Шар | Відповідальність | Залежить від |
|---|---|---|
| `components/` | UI модуля (RSC і клієнтські) | `actions`, `schemas`, `shared/ui` |
| `actions/` | Server Actions: перевірка сесії, парсинг Zod, виклик сервісу, мапінг помилок у `ActionResult` | `services`, `schemas` |
| `schemas/` | Zod-схеми вводу | `shared` |
| `services/` | Use cases, транзакції БД, координація модулів | `domain`, `repository`, публічні API інших модулів |
| `domain/` | Чисті функції й типи: розрахунки, правила, без I/O | `shared/money`, `shared/units` |
| `repository/` | Доступ до даних через Prisma для таблиць свого модуля | `shared/db` |
| `index.ts` | Публічний API модуля для інших модулів | — |

## 3. Modular Monolith Structure

### 3.1. Запропонована структура папок

```
LifeHub/
├─ AGENTS.md                    # правила для AI-агентів (джерело правди)
├─ CLAUDE.md                    # лише підключає AGENTS.md
├─ docs/                         # документація (цей набір) + docs/decisions/
├─ prisma.config.ts             # конфігурація Prisma CLI (схема, міграції, DATABASE_URL)
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts                    # категорії, одиниці, користувач
├─ public/                       # іконки, manifest (PWA)
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/
│  │  ├─ (app)/                  # захищена частина, спільний layout з навігацією
│  │  │  ├─ page.tsx             # Dashboard
│  │  │  ├─ finance/  (transactions, accounts, categories, budgets, analytics, recurring)
│  │  │  ├─ goals/
│  │  │  ├─ shopping/ (lists, planned, purchases)
│  │  │  ├─ food/     (recipes, menu)
│  │  │  ├─ pantry/
│  │  │  ├─ travel/
│  │  │  └─ assistant/
│  │  └─ api/                    # route handlers: export, uploads, ai, auth
│  ├─ generated/prisma/          # згенерований Prisma Client (не комітиться)
│  ├─ modules/
│  │  ├─ finance/   { domain, repository, services, actions, schemas, components, index.ts }
│  │  ├─ goals/
│  │  ├─ shopping/
│  │  ├─ catalog/                # довідник продуктів і категорій продуктів
│  │  ├─ food/                   # рецепти, меню, розрахунок інгредієнтів
│  │  ├─ pantry/
│  │  ├─ travel/
│  │  ├─ dashboard/              # лише читання з інших модулів
│  │  └─ ai/
│  ├─ shared/
│  │  ├─ money/                  # парсинг, форматування, арифметика в копійках
│  │  ├─ units/                  # одиниці, розмірності, конвертація
│  │  ├─ dates/                  # Europe/Kyiv, межі місяців і тижнів
│  │  ├─ db/                     # Prisma client (`db`), типи `Tx`/`DbClient` для транзакцій
│  │  ├─ auth/                   # отримання сесії, guard для actions
│  │  ├─ result/                 # ActionResult, типи помилок
│  │  ├─ lib/                    # дрібні утиліти без бізнес-логіки (cn для класів Tailwind)
│  │  ├─ hooks/                  # спільні клієнтські хуки (useMediaQuery, день 10)
│  │  └─ ui/                     # shadcn/ui і спільні компоненти (MoneyInput, DatePicker…)
│  └─ proxy.ts                   # Next.js 16 (колишній middleware.ts): редірект на /login без сесії
├─ tests/
│  ├─ integration/               # сервіси з тестовою БД
│  └─ e2e/                       # Playwright
└─ .env.example                  # шаблон змінних середовища (DATABASE_URL, TEST_DATABASE_URL…)
```

Unit-тести лежать поруч із кодом (`*.test.ts`).

### 3.2. Відповідальність модулів

| Модуль | Відповідає за | Не робить |
|---|---|---|
| `finance` | Рахунки, категорії, Transactions (єдиний реєстр), бюджети, аналітика, регулярні платежі, CSV | Не знає про списки покупок, рецепти чи подорожі, окрім необов'язкових ID-посилань |
| `goals` | Цілі, поповнення/зняття, прогрес, прогноз | Не створює транзакцій |
| `catalog` | Продукти, категорії продуктів, остання відома ціна | — |
| `shopping` | Списки, позиції, покупки (Purchase), великі покупки | Не рахує фінанси; транзакцію створює через `finance` |
| `food` | Рецепти, інгредієнти, заплановані страви, розрахунок потреби в інгредієнтах | Не пише в таблиці `shopping` напряму, а викликає `shopping` |
| `pantry` | Запаси, коригування, терміни | Не створює транзакцій |
| `travel` | Подорожі, бюджет подорожі, дні, документи, речі | Не зберігає власних витрат: факт — запит до `finance` за `tripId` |
| `dashboard` | Збирання віджетів | Нічого не записує |
| `ai` | Збирання контексту, виклик Claude API, валідація пропозицій | Не пише в БД напряму; застосування — через сервіси модулів після підтвердження |

### 3.3. Правила взаємодії модулів

1. Модуль імпортує інший модуль **лише через його `index.ts`** (публічні сервіси й типи). Імпорт чужого `repository/` або `domain/` заборонено — перевіряється ESLint-правилом `no-restricted-imports` (TD-5, день 27; див. «ESLint-правило меж» нижче).
2. Кожен модуль пише лише у свої таблиці. Міжмодульний запис — через публічний сервіс власника таблиці.
3. Операції, що зачіпають кілька модулів, виконуються в одній транзакції БД: сервіси приймають необов'язковий параметр `tx` (Prisma transaction client).
4. Залежності між модулями односпрямовані, без циклів:

```
shared ◄── finance ◄── goals
            ▲   ▲
            │   └──── travel
            │
catalog ◄── shopping ◄── food
   ▲           ▲         │
   └──── pantry ◄────────┘
dashboard, ai ──► (читають публічні сервіси всіх модулів)
```

Приклади:
- `shopping.checkout()` → `finance.createExpense({ ..., purchaseId }, tx)` + (P1) `pantry.addItems(..., tx)`.
- `food.buildShoppingNeeds()` → (P1) `pantry.getAvailable()` → `shopping.addItemsFromMealPlan(..., tx)`.
- `travel.getTripActuals(tripId)` → `finance.sumExpensesByTrip(tripId)`.

**Перевірка меж (день 14, модуль `finance`):** інші частини застосунку (сторінки `src/app`, `prisma/seed.ts`) беруть сервіси й типи лише з `index.ts`, компоненти — напряму з файлів (§4); `domain/` без I/O; кожна Server Action починається з `requireUser()`. Integration-тести свідомо імпортують `repository/` напряму (перевірка запитів і підміна для тестів збоїв). Відомі відхилення прибрав день 27 (TD-5, чистка `finance`). **День 15:** розбір тригерних помилок адаптера pg перенесено в `shared/db` (`isCheckViolation(error, тексти)`: SQLSTATE 23514 + текст `RAISE EXCEPTION`) — ним користуються сервіси категорій (`Category_hierarchy_check`) і транзакцій (`Transaction_category_kind_check`); `services/categories.ts` більше не імпортує `Prisma`. Залишалося:
- `services/seed-starter-categories.ts` писав у `Category` через Prisma напряму, без `repository/`. **Прибрано на дні 27:** advisory lock, підрахунок і пакетні вставки — функції `repository/category-repository.ts` (`lockStarterCategorySeed`, `countCategories`, `insertTopLevelCategories`, `insertSubcategories`); сервіс лише відкриває транзакцію й збирає дані, тип кореневого клієнта — `RootDbClient` із `shared/db`.

Друге відхилення (`UNEXPECTED_ERROR_MESSAGE` у `account-form.tsx`) прибрано на дні 25: тексти збоїв — у `shared/result/action-failure.ts` (§10).

**Перевірка меж (день 21, після тижня 3):** нових відхилень немає. `src/shared` не імпортує модулі; `domain/` `finance` без I/O (Prisma згадано лише в коментарях); сторінки `src/app` і layout застосунку беруть з `finance` компоненти напряму (§4), сервіси й типи — з `index.ts`; компоненти `finance` не імпортують `services/` і `repository/`, лише Server Actions; усі 18 Server Actions (рахунки 5, категорії 5, транзакції 5 мутацій + 3 завантаження) починаються з `requireUser()`; грошових обчислень через `parseFloat` / `Number()` немає (AC-F9). Обидва відхилення вище — без змін, день 27.

**ESLint-правило меж (день 27, TD-5):** вбудоване `no-restricted-imports` з шаблонами `regex` у `eslint.config.mjs`, без плагінів; порушення — помилка `lint`:
- `src/modules/**` — інший модуль лише через `@/modules/<модуль>` (`index.ts`); глибокі шляхи `@/modules/<модуль>/…` заборонені й для свого модуля (свої файли — відносним шляхом), як і відносні шляхи `../../…`, що виходять за межі модуля (тож шари модуля — без вкладених папок, або правило треба розширити); файли в корені модуля (`index.ts`) не імпортують `../…` взагалі;
- `src/modules/*/{services,actions,schemas,components,domain}` і файли в корені модуля — без `@/generated/*` і `@prisma/*`: Prisma лише в `repository/` (тип клієнта — `Tx` / `DbClient` / `RootDbClient` із `shared/db`);
- `src/modules/*/domain/**` — без I/O: `@/shared/db`, `@/shared/auth`, `@/shared/ui`, `@/shared/hooks`, `next`, `react`, `server-only`, вбудовані модулі Node (`node:*` і без префікса — `fs`, `fs/promises`, `path`, `crypto`…, список із `builtinModules`) і свої `..` / `../index`, `../repository`, `../services`, `../actions`, `../components`. Публічний `index.ts` іншого модуля domain імпортувати може (`dashboard/domain` бере чисту `assignCategoryColors` з `finance`): `db` створюється ліниво, тож імпорт I/O не виконує;
- `src/app/**`, файли в корені `src/` (`proxy.ts`), `prisma/**` — модуль через `index.ts`, напряму лише `components/` (§4), аліасом чи відносним шляхом (`../modules/…`, `./modules/…`, `../src/modules/…`), без `..` після назви модуля;
- `src/shared/**` — без `@/modules` і `@/app` (зокрема відносними шляхами).

Не перевіряється: `tests/` (integration-тести свідомо імпортують `repository/` і `actions/`), `vi.mock("…")` і динамічний `import()`, імпорт власного `@/modules/<модуль>` зсередини того самого модуля (ризик циклу — тримає рев'ю; для цього потрібен окремий блок на кожен модуль). Правило 2 (запис лише у свої таблиці) лінтер не бачить — його тримає рев'ю. На дні 27 правило знайшло одне порушення — сид категорій (прибрано вище); інших імпортів через межі не було.

**Модуль `dashboard` (день 23; день 24 — витрати за категоріями):** `domain/` (чисті функції), `services/` (лише читання), `components/` (серверні; єдиний клієнтський — кільце Recharts), `index.ts` без React. Фінанси читає тільки через `@/modules/finance` (сервіси й типи з `index.ts`); власних таблиць і Server Actions не має. Сторінка `src/app/(app)/page.tsx` збирає віджети й передає `NewTransactionPanel` з `finance` у слот `NewOperationDrawer`, як `/finance`. Після змін операцій і рахунків Server Actions `finance` оновлюють і `/` (`revalidatePath`).

## 4. Frontend Architecture

- **Server Components за замовчуванням** для читання даних (списки, Dashboard, звіти). Дані беруться з сервісів модулів напряму на сервері.
- **Рендеринг (TD-9, [ADR 0001](decisions/0001-disable-cache-components.md)):** `cacheComponents` і `partialPrefetching` вимкнені. Сторінки, що читають сесію або БД, рендеряться динамічно на кожен запит; `"use cache"` не використовуємо. `<Suspense>`/`loading.tsx` — для UX, не обов'язкові. Сторінка, що читає БД без сесії, викликає `await connection()`, щоб не пререндеритися під час збірки.
- **Client Components** лише там, де потрібна інтерактивність: форми, графіки, drag & drop, перемикачі.
- **Форми:** React Hook Form + Zod-схема модуля; той самий `schema` перевіряється на сервері в action. Поле суми — спільний компонент `MoneyInput` (рядок → копійки). **День 10 (рахунки):** `useForm<FormValues, unknown, Input>` із `zodResolver(schema)`; в action надсилаються сирі значення полів (`getValues()`), сервер розбирає їх тією ж схемою; `fieldErrors` з `ActionResult` → `setError` полів, решта — помилка рівня форми; збій сервера чи мережі — повідомлення за видом збою (§10), введене лишається. `MoneyInput` зберігає рядок у гривнях, після виходу з поля охайно форматує його (`normalizeMoneyInput` у `shared/money`), кнопка «±» — для від'ємних сум. Дата — нативний `<input type="date">` (`YYYY-MM-DD`; формат показу задає браузер). Форма — у `ResponsiveSheet` (`shared/ui`: висувна панель < 768 px, діалог ≥ 768 px).
- **UI модуля** (`modules/<m>/components`) сторінки в `src/app` імпортують напряму з файлів компонентів, а клієнтські компоненти — Server Actions з `actions/` напряму: `index.ts` модуля лишається без React і `"use server"`, бо його імпортують сид, сервіси інших модулів і integration-тести.
- **Мутації:** Server Actions; після успіху — `revalidatePath` потрібних сторінок (класична модель, ADR 0001; `revalidateTag(tag, "max")` — лише якщо з'явиться кеш із тегами, §15); повідомлення через toast.
- **Оптимістичні оновлення** — лише для дешевих дій (позначити позицію купленою), з відкатом при помилці.
- **Навігація:** desktop — бічна панель; mobile (< 768 px) — нижня панель із 5 пунктами (Головна, Фінанси, Покупки, Їжа, Ще) і плаваюча кнопка «+ Операція».
- **Локалізація:** тексти українською прямо в компонентах (одна мова, i18n-бібліотека не потрібна); форматування через `Intl` з `uk-UA`.
- **Доступність:** компоненти Radix, мітки полів, фокус, контраст.

## 5. Backend Architecture

- **Server Actions** для всіх мутацій зі сторінок. Кожна action: (1) перевіряє сесію, (2) парсить ввід Zod, (3) викликає сервіс, (4) повертає `ActionResult<T>`:
  `{ ok: true, data } | { ok: false, error: { code, message, fieldErrors? } }`.
- **Route Handlers** для: експорту CSV (стрім файлу), завантаження фото/документів, AI (стрімінг відповіді), Auth.js.
- **Сервіси** містять use cases і відкривають транзакції БД (`db.$transaction`, клієнт транзакції — тип `Tx` із `shared/db`) для багатокрокових операцій.
- **Доменні помилки** — типізовані (`ValidationError`, `NotFoundError`, `ConflictError`, `BusinessRuleError` з кодом правила, наприклад `BR-14`). Action перетворює їх на зрозумілі повідомлення українською.
- **`shared/result` (день 9):** `ActionResult<T>`, де помилка — `{ code, message, fieldErrors?, rule? }`; `code` — `validation` / `not_found` / `conflict` / `business_rule`, `fieldErrors` — `Record<поле, повідомлення[]>` (шлях через крапку, помилки рівня форми — `_form`), `rule` — порушене правило (`BR-15`). Помилки — класи-нащадки `DomainError` з повідомленнями українською. Сервіси кидають їх; action ловить через `runAction(fn)` / `toActionResult(error)`, а недоменні помилки (збій БД, баг, `redirect()` guard'а) прокидаються далі в error boundary. `fieldErrorsFromZod` / `parseOrThrow` перетворюють помилки Zod на `ValidationError`. Модуль без серверних залежностей — тип `ActionResult` доступний клієнтським формам.
- **Сервіси приймають розібраний ввід:** Server Action парсить Zod-схему модуля (поля форми — рядки; на виході `Kopecks`, `IsoDate`) і передає сервісу вихідний тип схеми; сервіс перевіряє бізнес-правила, а БД — обмеження. Приклад — `finance` (день 9): `createAccount(AccountInput, tx?)`, `updateAccount`, `archiveAccount`, `restoreAccount` (день 10, PRODUCT Q12: назва, зайнята активним рахунком, — `ConflictError`), `deleteAccount`, `listAccounts`, `getAccount`. Server Actions рахунків (день 10) — `modules/finance/actions/accounts.ts`: `requireUser()` → `parseOrThrow(accountInputSchema)` → сервіс у `runAction` → `revalidatePath("/finance/accounts")` після успіху; клієнту повертається лише `{ id, name }`.
- **Категорії (`finance`, день 11):** `createCategory({ name, kind, parentId })`, `renameCategory(id, { name })` (тип і батька не змінюють), `archiveCategory`, `restoreCategory`, `deleteCategory`, `listCategories({ kind?, includeArchived? })`, `getCategory` і **`listCategoryOptions(kind, { topLevelOnly? })`** — єдине джерело варіантів для будь-якого вибору категорії (форма підкатегорії, з дня 15 — форма операції): лише активні, підкатегорія — лише під активним батьком (чиста функція `toCategoryOptions` у `domain/category.ts`). Створення блокує рядок батька (`FOR UPDATE`) і перевіряє: існує, активний, верхнього рівня, того самого типу — інакше `ValidationError` поля `parentId`; тригер `Category_hierarchy_check` — остання лінія. Нова категорія — остання серед сусідів (`max(sortOrder) + 1`). Архівування й відновлення — за PRODUCT Q13 (батьківська разом з підкатегоріями з тим самим `archivedAt`). Server Actions — `modules/finance/actions/categories.ts`, сторінка `/finance/categories` (`?kind=income` — вкладка доходів), вибір — `CategorySelect` (нативний `<select>` з `<optgroup>`).
- **Транзакції — дохід і витрата (`finance`, день 15):** `createTransaction(TransactionCreateInput, tx?)` — у одній транзакції БД: пошук за `clientRequestId` (повтор → наявний запис), блокування рахунку й категорії `FOR SHARE` (спершу батька, потім підкатегорії — той самий порядок, що в `archiveCategory`/`restoreCategory`, щоб не було взаємоблокувань), перевірки — рахунок існує й не архівний (BR-15), категорія існує, того самого типу, що й операція (BR-13), не архівна й з активним батьком — інакше `ValidationError` поля `accountId` / `categoryId`; вставка. Паралельний дубль ключа впирається в `Transaction_clientRequestId_key` (P2002) після фіксації транзакції-переможця — сервіс повертає її запис; у транзакції викликача (`tx`) такий дубль перериває її, тож помилка прокидається (послідовний повтор і з `tx` повертає наявний запис). Тригер `Transaction_category_kind_check` — остання лінія, його порушення → помилка поля «категорія» (`isCheckViolation`). Сервіс сам перевіряє суму (ціла, 1…`MAX_AMOUNT_KOPECKS`), дату й опис (обрізання, порожній → `null`, ≤ 500) — для викликів інших модулів без схеми форми. `getTransactionFormOptions()` — активні рахунки, варіанти категорій обох типів через `listCategoryOptions`, нещодавно використані групи — першими (`orderCategoryOptionsByRecentUse`, SQL `groupBy` за `max(createdAt)`), рахунок за замовчуванням — останній використаний активний (`pickDefaultAccountId`). Server Actions — `modules/finance/actions/transactions.ts`: `createTransactionAction` (`requireUser()` → `parseOrThrow(transactionCreateSchema)` → сервіс; після витрати — баланс рахунку на дату операції або сьогодні, що пізніше, для попередження про від'ємний баланс; `revalidatePath` для `/finance`, `/finance/accounts`, `/`) і `loadTransactionFormAction` (свіжі варіанти при кожному відкритті панелі: layout не перерендерюється під час клієнтської навігації). Форма — `TransactionForm` у `NewTransactionPanel`, яку layout передає в слот `NewOperationDrawer` (`shared/ui`) — `shared` модулі не імпортує; `clientRequestId` — `newRequestId()` (`shared/lib`: `crypto.randomUUID`, поза secure context — UUID v4 з `crypto.getRandomValues`) при відкритті форми, не змінюється між повторами; збій мережі — «Не вдалося отримати відповідь сервера. Натисніть «Зберегти» ще раз — операцію не буде задубльовано» (повтор у тій самій формі безпечний, нове відкриття — новий ключ). `ResponsiveSheet` приймає необов'язковий `trigger` (Radix Trigger: фокус після закриття повертається на кнопку). Варіанти форми без `tx` читаються паралельно (`Promise.all`).
- **Зміна й видалення операції (`finance`, день 17, USER_FLOWS §4):** `updateTransaction(id, TransactionUpdateInput, tx?)` — схема `transactionUpdateSchema` = схема створення без `type` і `clientRequestId` (тип не змінюється, зайві поля відкидаються); у одній транзакції БД операція блокується `FOR NO KEY UPDATE` (`lockTransactionForUpdate(id, tx, "update")`: ключ не змінюється, тож майбутні FK на операцію не чекатимуть; видалення — `FOR UPDATE`), далі рахунок і категорія — тією самою перевіркою, що й під час створення (`checkReferences`: `FOR SHARE`, батько → підкатегорія, тип категорії = тип операції, BR-13), але поточні архівні рахунок і категорію можна лишити (`isReferenceAllowed`, PRODUCT Q17). Немає операції чи некоректний id — `NotFoundError` (`parseTransactionId` у схемі; дія оновлює сторінки лише для коректного id); переказ — `ConflictError` (його редагування — день 19). `deleteTransaction(id, tx?)` — блокування й фізичне видалення, повертає видалений запис (для toast); повтор — `NotFoundError`. `getTransactionEditData(id)` — операція, `getTransactionFormOptions()` і поточні архівні рахунок/категорія окремо. Server Actions: `loadTransactionEditAction`, `updateTransactionAction(id, values)` (після витрати — баланс для попередження, як у створенні), `deleteTransactionAction(id)`; `revalidatePath` для `/finance`, `/finance/accounts`, `/` — після успіху і після `not_found` (рядок зник в іншій вкладці). У `Transaction` немає власника (один користувач, ADR 0003) — доступ перевіряє `requireUser()` кожної дії. Конкурентні зміни з двох вкладок — «останнє збереження перемагає» (без версій). Відоме обмеження: попередження про від'ємний баланс після зміни — лише для рахунку витрати після збереження (як у USER_FLOWS §2); старий рахунок при перенесенні витрати чи зменшенні доходу не перевіряється. Баланс не зберігається, тож оновлюється сам.
- **Переказ — логіка (`finance`, день 18, FIN-4, USER_FLOWS §3):** `createTransfer(TransferCreateInput, tx?)` — рівно один запис `transfer` (BR-1): `accountId` — рахунок «звідки», `toAccountId` — «куди», без категорії (BR-13). Схема `transferCreateSchema` (поля — `transferFieldsSchema`: сума > 0, дата, два uuid, опис, `clientRequestId`) і уточнення BR-14 — помилка поля `toAccountId` «Оберіть інший рахунок — переказ на той самий рахунок неможливий»; порівняння — чиста `isSameAccountTransfer` (`domain/transaction.ts`, без урахування регістру uuid). Сервіс сам перевіряє суму, дату, опис та id (для викликів без схеми), той самий рахунок — `BusinessRuleError` `BR-14` з тією самою помилкою поля. У одній транзакції БД: пошук за `clientRequestId` (повтор → наявний запис; паралельний дубль — P2002 → запис переможця, як у `createTransaction`), блокування обох рахунків `FOR SHARE` (архівування чи видалення рахунку чекає кінця переказу; сталий порядок за id — запас для майбутніх ексклюзивних блокувань), перевірка — існують і не в архіві (BR-15; помилки обох полів одразу), вставка. `Transaction_type_check` — остання лінія BR-14 (`isCheckViolation` → та сама помилка). Від'ємний баланс рахунку «звідки» дозволено (Q9). Баланс (день 13) і історія (день 16) уже обробляли переказ: баланс — `transferOut`/`transferIn`, підсумки дня й агрегати доходів/витрат переказ не враховують (BR-2). Server Action і форма — день 19; для неї: повтор ключа повертає запис будь-якого типу (як у доходу/витрати), тож ключ — новий для кожного типу форми; уточнення BR-14 у схемі спрацьовує після розбору решти полів — за потреби показувати обидві помилки одразу (Zod `when`).
- **Переказ — UI і зміна (`finance`, день 19, USER_FLOWS §3–§4):** Server Actions `createTransferAction(values)` (`transferCreateSchema` → `createTransfer`) і `updateTransferAction(id, values)` (`transferUpdateSchema` = поля переказу без `clientRequestId` з тим самим уточненням BR-14 → `updateTransfer`) повертають `TransferActionData` з балансом рахунку «звідки» (попередження про від'ємний, як після витрати); ключ, що вже належить доходу/витраті, — `ConflictError` (і навпаки в `createTransactionAction`). `updateTransfer(id, input, tx?)`: `FOR NO KEY UPDATE` переказу, `FOR SHARE` обох рахунків (`checkTransferAccounts` зі спільною перевіркою `isReferenceAllowed`: поточний архівний рахунок можна лишити лише в його ролі, PRODUCT Q17), дохід чи витрата — `ConflictError`, той самий рахунок — `BusinessRuleError` BR-14 (і як остання лінія `Transaction_type_check`). `updateTransaction` для переказу, як і раніше, — `ConflictError`. `TransactionEditData` — об'єднання `IncomeExpenseEditData | TransferEditData` (розрізняється за `transaction.type`; для переказу — `archivedFromAccount` / `archivedToAccount`). UI: спільний сегмент `OperationTypeToggle`, форма `TransferForm`; `NewTransactionPanel` перемикає форми й тримає окремі ключі ідемпотентності для кожного виду форми (повтор ключа повертає запис будь-якого типу, день 18), а введене переносить `OperationDraft`. У формі рахунок «звідки» у «куди» неактивний (`selectTransferFromAccount` скидає «куди» при збігу), тож BR-14 з UI не досяжне, але сервер його перевіряє. Видалення переказу — той самий `deleteTransactionAction`. Відоме обмеження (як у дня 17): попередження про від'ємний баланс — лише для рахунку «звідки» після збереження; рахунок «куди» при зменшенні суми, зміні напрямку чи видаленні переказу не перевіряється.
- **Ідемпотентність створення:** форми надсилають `clientRequestId` (UUID, генерується при відкритті форми). Для Transaction, Purchase, передачі меню в список він зберігається з унікальним індексом; повтор повертає вже створений запис. Рахунки й категорії `clientRequestId` не зберігають (рішення дня 9): дубль створення відхиляє унікальний індекс назви серед неархівних (`ConflictError` поля «назва»), а форма блокує кнопку на час надсилання.

## 6. Data Layer

- Prisma Client — один екземпляр `db` (`shared/db`), без глобальних побічних ефектів у тестах. Генератор `prisma-client` (Prisma 7) пише клієнт у `src/generated/prisma`; підключення — driver adapter `@prisma/adapter-pg` з `DATABASE_URL`. Клієнт створюється ліниво (під час першого запиту, не під час імпорту — тож unit-тести й `build` не потребують `DATABASE_URL`) і кешується на `globalThis`, щоб HMR не відкривав нові пули з'єднань.
- Репозиторії модулів — тонкі функції над Prisma з явними `select`, щоб не тягнути зайві поля.
- **Агрегації в БД:** суми, групування за категоріями й місяцями виконуються в SQL (`groupBy`, `aggregate` або `$queryRaw` з параметрами), а не в JavaScript по всіх рядках.
- **Похідні показники не зберігаються** (баланси, факти бюджетів, прогрес цілей, факт подорожі): вони обчислюються із джерельних даних. Кешування — лише за доведеної потреби (див. §15).
- **Гроші:** колонки `Int` у копійках (PostgreSQL `integer`). Межа значення однієї суми — 10 000 000 ₴ (1 000 000 000 коп.) на рівні валідації; агрегати SQL повертають `bigint`, сервіс перетворює їх у `number` (безпечно до 2^53).
- **Кількості інгредієнтів і запасів:** `Decimal(12,3)` + одиниця. Арифметика — через `Prisma.Decimal`.
- **Дати подій** (транзакція, страва, поповнення): тип `DATE` (`@db.Date`), у коді — рядок `YYYY-MM-DD` в поясі `Europe/Kyiv`. Технічні мітки (`createdAt`, `updatedAt`) — `timestamptz`.
- **`shared/dates`** (день 6, date-fns + `@date-fns/tz`): тип `IsoDate` (рядок `YYYY-MM-DD`, лише існуючі дати, рік 1000–9999; порівнюється як текст); `todayInKyiv()` і `toKyivDate(instant)` — дата за київським годинником незалежно від поясу сервера; `monthBounds` / `weekBounds` (пн–нд) повертають межі включно `{ start, end }`, `addDays`, `isWithinRange`; `formatDate` → `ДД.ММ.РРРР`, `parseDisplayDate` / `parseIsoDate` → `{ ok, value } | { ok: false, code, message }` з українським повідомленням; `toDbDate` / `fromDbDate` — значення `@db.Date` (`Date` опівночі UTC). Календарна арифметика ведеться в UTC, тож переходи на літній/зимовий час на межі не впливають.

## 7. Database Strategy

### 7.1. Концептуальна модель

Назви — робочі; остаточна схема створюється в Prisma під час розробки.

| Сутність | Ключові поля | Модуль |
|---|---|---|
| User | email, passwordHash | auth |
| LoginAttempt | email (нормалізований), createdAt — лише невдалі спроби входу, без FK на User (§8, день 5) | auth |
| Account | name, kind (`cash`/`bank`/`savings`), openingBalance (коп., може бути < 0), openingDate (`DATE`), sortOrder, archivedAt | finance |
| Category | name, kind (`income`/`expense`), parentId? (лише верхній рівень, той самий kind), sortOrder, archivedAt | finance |
| **Transaction** | type (`income`/`expense`/`transfer`), amount (коп., > 0), date, accountId, toAccountId? (лише transfer), categoryId? (не для transfer), description? (null — без опису), tripId?, purchaseId? (unique), recurringPaymentId?, occurrenceDate?, clientRequestId (unique) | finance |
| MonthlyBudget | month (`YYYY-MM`, unique) | finance |
| BudgetLine | budgetId, categoryId, planned (коп.); unique(budgetId, categoryId) | finance |
| RecurringPayment (P1) | name, type, amount, accountId, categoryId, frequency, interval, startDate, endDate?, archivedAt | finance |
| SavingsGoal | name, target (коп.), targetDate?, accountId? (P1), status, archivedAt | goals |
| GoalContribution | goalId, kind (`deposit`/`withdrawal`), amount (коп., > 0), date, note | goals |
| ProductCategory | name (Овочі, Молочне…) | catalog |
| Product | name (unique, нормалізована), productCategoryId, defaultDimension (`mass`/`volume`/`count`), lastPrice? (коп. за базову одиницю) | catalog |
| ShoppingList | name, archivedAt | shopping |
| ShoppingListItem | listId, productId?, name, productCategoryId? (категорія позиції), quantity?, unit?, isBought, boughtAt?, estimatedPrice?, purchaseId?, source (`manual`/`meal_plan`), position | shopping |
| Purchase | date, total (коп.), listId?, note, clientRequestId (unique) | shopping |
| PlannedPurchase | name, estimatedCost (коп.), targetDate?, priority, status (`planned`/`bought`/`cancelled`), goalId?, purchaseId? | shopping |
| Recipe | name, description, photoKey?, prepTimeMinutes?, servings (> 0), instructions, archivedAt | food |
| RecipeCategory + RecipeToCategory | M:N | food |
| RecipeIngredient | recipeId, productId, quantity? (null для «за смаком»), unit, note, position | food |
| MealPlanEntry | date, mealType (`breakfast`/`lunch`/`dinner`/`snack`), recipeId, servings (≥ 1), position, note | food |
| PantryItem (P1) | productId, quantity (≥ 0), unit, purchasedAt, expiresAt?, note | pantry |
| Trip (P1) | name, destination, startDate, endDate, status, notes | travel |
| TripBudgetLine (P1) | tripId, categoryId (категорія витрат finance), planned (коп.) | travel |
| TripDay (P1) | tripId, date, plan, places | travel |
| TripDocument (P1) | tripId, kind (`booking`/`document`/`link`), title, reference, url?, fileKey?, date? | travel |
| TripPackingItem (P1) | tripId, name, isPacked, position | travel |

**Уточнення концептуальних зв'язків із завдання:**
- `MealPlan → MealSlots → Recipes`: окрема таблиця «меню» не потрібна. Слот = пара (дата, прийом їжі), а «меню тижня» — діапазон дат. Таблиця `MealPlanEntry` зберігає страву в слоті. Це простіше, ніж MealPlan + MealSlot, і повністю покриває вимоги; якщо знадобляться назви/шаблони меню — додамо `MealPlanTemplate` (P2).
- `Pantry → Products`: Pantry — це набір `PantryItem`, кожен посилається на `Product`.
- `Transaction → Purchase`: покупка має щонайбільше одну транзакцію (`Transaction.purchaseId` unique); покупка може не мати транзакції («відмітити без транзакції»).
- `Trip → Actual Transactions`: факт подорожі — це запит до Transactions за `tripId`, а не окрема таблиця.

### 7.2. Зв'язки

```
Account 1─* Transaction *─0..1 Category (лише income/expense; у transfer категорії немає)
Category 1─* Category (parentId, підкатегорії)
Account 1─* Transaction (toAccount, лише transfer)
Transaction *─0..1 Trip ; Transaction 0..1─0..1 Purchase ; Transaction *─0..1 RecurringPayment
MonthlyBudget 1─* BudgetLine *─1 Category
SavingsGoal 1─* GoalContribution ; SavingsGoal *─0..1 Account
ShoppingList 1─* ShoppingListItem *─0..1 Product ; ShoppingListItem *─0..1 Purchase
PlannedPurchase *─0..1 SavingsGoal ; PlannedPurchase 0..1─0..1 Purchase
Recipe 1─* RecipeIngredient *─1 Product ; Recipe *─* RecipeCategory
Recipe 1─* MealPlanEntry
Product 1─* PantryItem ; Product *─1 ProductCategory
Trip 1─* TripBudgetLine *─1 Category ; Trip 1─* TripDay ; Trip 1─* TripDocument ; Trip 1─* TripPackingItem
```

### 7.3. Цілісність на рівні БД

Prisma не описує CHECK-обмеження, тому вони додаються сирим SQL у міграціях:
- `Transaction.amount > 0`; `GoalContribution.amount > 0`; `BudgetLine.planned >= 0`.
- `type = 'transfer'` ⇒ `toAccountId IS NOT NULL AND categoryId IS NULL AND toAccountId <> accountId`.
- `type IN ('income','expense')` ⇒ `categoryId IS NOT NULL AND toAccountId IS NULL`.
- `Recipe.servings > 0`; `MealPlanEntry.servings >= 1`; `PantryItem.quantity >= 0`.
- **Account, Category (день 8, міграція `accounts_categories`):** назва без пробілів по краях, не порожня, ≤ 100 символів (`*_name_check`; `btrim` прибирає лише звичайний пробіл, тож повне обрізання пробільних символів — у сервісі); `Account.openingBalance` у межах ±1 000 000 000 коп. (`MAX_AMOUNT_KOPECKS`); `Category.parentId <> id`.
- Унікальність назв — часткові індекси з виразами (у `schema.prisma` їх немає, `prisma migrate diff` їх не чіпає): рахунок — `lower(name)` серед неархівних (`Account_name_active_key`); категорія — `(kind, COALESCE(parentId, нульовий uuid), lower(name))` серед неархівних (`Category_name_active_key`). Заархівований дублікат не заважає; однакові назви під різними батьками чи різних типів дозволені. `lower()` коректний для кирилиці (БД з провайдером `builtin`, `C.UTF-8`).
- Ієрархія категорій (FIN-5, Q8) — тригер `Category_hierarchy_check` (CHECK не бачить інших рядків): батько — лише категорія верхнього рівня (не глибше 2 рівнів), того самого `kind`; категорію з підкатегоріями не можна зробити підкатегорією чи змінити її `kind`. Помилка — `check_violation` (SQLSTATE 23514) з українським повідомленням.
- **Transaction (день 12, міграція `transactions`):** `Transaction_amount_check` — `0 < amount ≤ 1 000 000 000` коп. (BR-12, `MAX_AMOUNT_KOPECKS`); `Transaction_type_check` — правила полів за типом вище (BR-13, BR-14); `Transaction_description_check` — опис `NULL` або 1–500 символів (порожній рядок не зберігається); `clientRequestId` — `UUID NOT NULL UNIQUE` (ідемпотентність форм). Поля `tripId`, `purchaseId`, `recurringPaymentId`, `occurrenceDate` додаються разом із таблицями-власниками (дні 50, 71, 92).
- Тип категорії транзакції (BR-13) — тригери (CHECK не бачить інших рядків): `Transaction_category_kind_check` — дохід лише з категорією доходів, витрата — з категорією витрат (категорію читає `FOR SHARE`; переказ з категорією тригер пропускає — його відхиляє `Transaction_type_check`); `Category_kind_in_use_check` — тип категорії, що вже є в транзакціях, не змінюється. Помилка — `check_violation` (SQLSTATE 23514) з українським повідомленням.

Політики видалення:
- `Account`, `Category`, `Product` з посиланнями — `RESTRICT` (лише архівування, BR-15). Для `Transaction` (день 12): `accountId`, `toAccountId` → `Account` і `categoryId` → `Category` — `RESTRICT`; сервіси `deleteAccount` / `deleteCategory` спершу перевіряють наявність транзакцій і повертають `ConflictError` BR-15, FK — остання лінія захисту. `Category.parentId` → `Category` — теж `RESTRICT`: батька з підкатегоріями видалити не можна.
- `Trip` → `Transaction.tripId` — `SET NULL` (після підтвердження в UI).
- `Transaction.purchaseId` → `Purchase` — `RESTRICT`: видалення транзакції не зачіпає покупку (вона лишається «без транзакції»), а покупку з транзакцією видалити не можна, доки транзакцію не видалено.
- `Recipe` з `MealPlanEntry` — `RESTRICT` (лише архівування); `RecipeIngredient` — `CASCADE` з рецептом.
- `ShoppingList` → `ShoppingListItem` — `CASCADE`; `SavingsGoal` → `GoalContribution` — `CASCADE` після підтвердження.

Індекси: `Transaction(date)`, `Transaction(accountId, date)`, `Transaction(toAccountId, date)`, `Transaction(categoryId, date)`, `Transaction(tripId)`, `MealPlanEntry(date)`, `ShoppingListItem(listId)`, `PantryItem(productId)`, `GoalContribution(goalId)`.

### 7.4. Міграції та сид

- Кожна зміна схеми — окрема міграція з осмисленою назвою; міграції не редагуються після застосування.
- `seed.ts` (ідемпотентний): користувач (пароль з env), стартові категорії доходів і витрат українською, категорії продуктів, категорії рецептів.
- Стартові категорії (день 8, `finance`: `domain/starter-categories.ts`, `seedStarterCategories`) додаються **лише в порожню таблицю `Category`**, в одній транзакції під `pg_advisory_xact_lock` — або весь набір, або нічого. Після першого запуску категорії належать користувачеві: перейменовані чи заархівовані стартові категорії повторний сид не повертає, а нові позиції стартового набору в уже заповнену базу не додаються.
- Тестова БД — окрема гілка Neon `test` (`TEST_DATABASE_URL`, ADR 0002), очищається перед кожним integration-тестом (`tests/integration/reset-database.ts`). Налаштування Vitest (проєкт `integration` у `vitest.config.mts`, зроблено на дні 5) підставляє `process.env.DATABASE_URL = process.env.TEST_DATABASE_URL` до першого звернення до `db` і застосовує міграції до гілки `test` (`migrate deploy` з тим самим підставленим URL).
- E2E (Playwright, день 6) теж використовують гілку `test`: `playwright.config.ts` запускає `next dev` (порт 3100) з `DATABASE_URL` = `TEST_DATABASE_URL`, а `tests/e2e/global-setup.ts` в окремому процесі (`tsx`, бо Prisma Client — ESM) застосовує міграції, очищає базу й сидить користувача `e2e@lifehub.test` з випадковим паролем на кожен прогін. Integration- і e2e-тести не запускаються одночасно.
- Команди: `db:migrate` (`migrate dev` — нова міграція), `db:deploy` (`migrate deploy`), `db:reset` (`migrate reset` — лише dev/test), `db:status`, `db:generate`, `db:studio`. Prisma 7 не генерує клієнт автоматично — це робить `postinstall`/`db:generate`.

## 8. Authentication and Data Security

- **Один користувач** ([ADR 0003](decisions/0003-auth-credentials-argon2id.md)). Auth.js v5 з Credentials-провайдером; хеш пароля argon2id у таблиці `User`; початковий користувач — ідемпотентний сид (`npm run db:seed`) зі змінних `AUTH_USER_EMAIL` / `AUTH_USER_PASSWORD`. Реєстрації немає; сид не створює другого користувача.
- **Сесія:** зашифрований JWT (Auth.js, `AUTH_SECRET`) у cookie httpOnly, SameSite=Lax, на HTTPS — Secure; термін 30 днів від останньої активності.
- **Захист:** `src/proxy.ts` (Next.js 16, колишній `middleware.ts`) перенаправляє сторінки на `/login?from=…`, а `/api/*` без сесії отримує 401; Server Action (POST із `Next-Action`) без сесії — теж 401, а не редірект, щоб відкрита форма показала «Сесію завершено» й не втратила введене (§10; `content-type` — рівно `text/plain`, інакше Next.js не передасть текст — перевірити після деплою); **кожна Server Action і Route Handler додатково перевіряє сесію** guard'ом із `shared/auth`: `requireUser()` (без сесії — редірект на `/login`) або `getCurrentUser()` (для Route Handlers: `null` → 401); обидва перевіряють, що користувач сесії існує в БД, тож сесія видаленого користувача недійсна. Layout застосунку теж викликає `requireUser()`. Єдина action без guard — вхід.
- **Обмеження спроб входу:** після 5 невдалих спроб за 15 хв вхід для цього email блокується, доки найстаріші невдачі не вийдуть за межі вікна (таблиця `LoginAttempt`, лише невдачі; успіх очищує; спроби одного email серіалізуються advisory lock'ом, щоб паралельні запити не обходили ліміт). Повідомлення не розрізняє «немає користувача» і «хибний пароль».
- **Секрети** (`DATABASE_URL`, `AUTH_SECRET`, `ANTHROPIC_API_KEY`, ключі сховища) — тільки в змінних середовища на сервері; `.env*` у `.gitignore`; `.env.example` без значень.
- **Ввід:** усе через Zod; SQL — лише через Prisma або параметризований `$queryRaw`.
- **Файли:** перевірка MIME і розміру (фото ≤ 5 МБ, документи ≤ 10 МБ); випадкові ключі файлів; доступ до файлів подорожей — лише після автентифікації.
- **HTTPS** у продакшні; заголовки безпеки (CSP, `X-Content-Type-Options`, `Referrer-Policy`).
- **Приватність AI:** у Claude API передаються лише дані, потрібні для вибраного сценарію, і лише після підтвердження користувача (див. §14).

## 9. Financial Data Handling

### 9.1. Гроші
Рішення й альтернативи — [ADR 0004](decisions/0004-money-in-kopecks.md).
- Тип у коді — `Kopecks` (branded `number`, безпечне ціле); `toKopecks(n)` перевіряє значення (`RangeError` для дробового/NaN/поза безпечним діапазоном). Модуль `shared/money`:
  - `parseUah("1 234,56") → { ok: true, value: 123456 }` — розбір рядка без `parseFloat`: ціла й дробова частини окремо, кома або крапка, максимум 2 знаки, будь-які пробіли (зокрема нерозривні) ігноруються, `₴` у кінці допускається. Помилка — `{ ok: false, code, message }` з українським повідомленням (`empty`, `invalid`, `too_many_decimals`, `negative`, `out_of_range`). Модуль суми ≤ 10 000 000 ₴ (`MAX_AMOUNT_KOPECKS`). Від'ємні (мінус `-` або `−`) — лише з опцією `allowNegative` (початковий баланс рахунку); нуль приймається, правило «> 0» (BR-12) перевіряють схеми модулів.
  - `formatUah(123456) → "1 234,56 ₴"` через `Intl.NumberFormat('uk-UA')` для цілих гривень; пробіли нерозривні, завжди 2 знаки копійок, від'ємні — з типографським мінусом `−` (U+2212).
  - `add`, `subtract`, `negate`, `sum` — лише цілочисельні, вихід за безпечний діапазон — `RangeError`; `percentOf(part, whole)` повертає звичайне `number` (відсоток може бути дробовим, але це не гроші; `whole ≤ 0` — `RangeError`, обмеження 0–100 % — у домені); `allocate(total, ratios)` — розподіл методом найбільшого залишку, Σ частин = `total`.
- Заборонено: `parseFloat`/`Number()` для сум, множення гривень на 100 у float, зберігання сум як `Float`/`Decimal` у грошових колонках. ESLint забороняє `parseFloat`/`Number.parseFloat` в усьому `src/` і виклик `Number(...)` у `src/shared/money`.

### 9.2. Реєстр транзакцій
- Єдина таблиця `Transaction` для всіх модулів (BR-1). Інші модулі посилаються на неї через необов'язкові FK (`tripId`, `purchaseId`, `recurringPaymentId`).
- Функції `finance` для інших модулів: `createExpense`, `sumExpensesByTrip`, `getMonthSummary`, `getSpendingByCategory` — усі приймають `tx?`.

### 9.3. Розрахунки (у `finance/domain` + SQL-агрегації)
- **Баланс рахунку:** `openingBalance + Σincome − Σexpense + Σtransfer_in − Σtransfer_out` до дати (PRODUCT.md §10.2). День 13: формула — `finance/domain/balance.ts` (`computeAccountBalance` складає SQL-агрегати з початковим балансом через `shared/money`; `accountBalanceDelta` — вплив однієї операції, еталон для тестів); агрегація — `repository/balance-repository.ts` (`groupBy` + `SUM` за `(accountId, type)` і за `toAccountId` для переказів, `date ≤ asOf`); сервіс `listAccountsWithBalances` / `getAccountBalances` читає рахунки й обидві суми однією пакетною транзакцією `db.$transaction([...], { isolationLevel: "RepeatableRead" })` — узгоджений знімок без інтерактивної транзакції та її тайм-аутів; з `tx` викликача запити йдуть у його транзакції з його рівнем ізоляції (за `ReadCommitted` знімок між запитами не гарантується — для узгодженості викликач обирає `RepeatableRead`). Дата за замовчуванням — сьогодні за Києвом (Q11); нижньої межі за `openingDate` немає (Q14). Баланс не зберігається.
- **Доходи / витрати періоду:** лише `income` / `expense`; `transfer` виключено (BR-2). **Підсумки місяця (день 22, DSH-2):** `getMonthSummary({ date? }, tx?)` → `{ month, income, expense }` — межі `monthBounds(date)` (без дати — місяць сьогоднішньої дати за Києвом), сума — та сама агрегація `sumIncomeExpense({ from, to })`, що й підсумок історії (умова «без переказів» не дублюється). Дата операції — `DATE` без часу (A4), тож операція 31-го о 23:59 за Києвом належить старому місяцю, а 1-го о 00:00 — новому. Операції з майбутньою датою входять у свій місяць (Q11): поточний місяць рахується повністю, не по сьогодні. Архівні рахунки й категорії не виключаються.
- **Загальний баланс (день 23, DSH-1, Dashboard):** `dashboard` → `getFinanceOverview({ today? })` → `{ total, count, month }`: `listAccountsWithBalances({ asOf: today })` без `includeArchived` (лише неархівні рахунки, PRODUCT §10.2) і `getMonthSummary({ date: today })` паралельно, з одним «сьогодні» за Києвом; сума балансів — `summarizeAccounts` (`dashboard/domain`, `shared/money` `sum`). Операції з майбутньою датою входять у баланс у свій день (Q14), а в підсумок місяця — одразу (Q11). Переказ на архівний рахунок зменшує загальний баланс активних рахунків. Нічого не зберігається.
- **Витрати за категоріями (день 24, DSH-4, FIN-9):** `finance` → `getMonthCategorySpending({ date? }, tx?)` → `{ month, total, categories }`. SQL — `repository/category-spending-repository.ts`: `groupBy categoryId` + `SUM` лише `expense` (BR-2) у межах `monthBounds` і всі категорії витрат, зокрема архівні (BR-15), — однією пакетною транзакцією `RepeatableRead` (з `tx` викликача — у його транзакції). Згортання — чиста `rollUpCategorySpending` (`finance/domain/category-spending.ts`): сума батька = власні витрати + усі підкатегорії; сирота — окремо; невідома категорія — помилка; сортування за сумою спадно. Ту саму функцію використає факт бюджету (день 30). `total` = витрати `getMonthSummary`. Кольори категорій — `finance/domain/category-color.ts` (`categoryColorIndex` — закріплений за id, `assignCategoryColors` — без збігів у межах однієї діаграми). `dashboard` → `getCategorySpendingWidget({ today? })` → топ-4 + «Інше», цілі відсотки з сумою 100 (`wholePercents`, найбільший залишок) і номери кольорів (`toCategorySpendingWidget`). Кільце — клієнтський компонент Recharts (`dashboard/components/category-donut.tsx`, `"use client"`), решта картки — серверний компонент; кольори — CSS-змінні `--chart-1…7`.
- **Факт бюджету категорії:** Σ`expense` категорії та її підкатегорій за місяць у поясі `Europe/Kyiv`.
- **Залишок бюджету:** план − факт (може бути від'ємним).
- **Ціль:** Σ deposit − Σ withdrawal; прогрес і прогноз — у `goals/domain`.
- **Факт подорожі:** Σ`expense` з `tripId`.
- Кожна формула має unit-тести з крайовими випадками (порожні дані, перекази, підкатегорії, межі місяця о 00:00 за Києвом, архівні категорії).

### 9.4. Багатокрокові операції (одна транзакція БД)
- Оформлення покупки: Purchase + Transaction + оновлення позицій (+ PantryItem у P1).
- Передача інгредієнтів у список покупок: створення/оновлення кількох позицій.
- Збереження рецепта з інгредієнтами.
- Підтвердження регулярного платежу: Transaction з unique(`recurringPaymentId`, `occurrenceDate`).
- Збереження бюджету з рядками; копіювання бюджету.
- Застосування AI-пропозиції меню.

## 10. Validation and Error Handling

- **Zod-схеми** в `modules/<m>/schemas` — одне джерело правил для форми й сервера. Повідомлення українською.
- Рівні валідації: (1) форма (миттєвий відгук), (2) action (Zod — довіряємо лише цьому), (3) сервіс/домен (бізнес-правила BR-…), (4) БД (CHECK, FK, unique) — остання лінія захисту.
- Типові помилки та реакція:

| Ситуація | Реакція |
|---|---|
| Некоректна сума (0, від'ємна, > 2 знаків, > ліміту) | Помилка поля |
| Відсутня/архівна категорія або рахунок | Помилка поля «Оберіть категорію» |
| Некоректна дата (неіснуюча, порожня; для подорожі кінець < початок) | Помилка поля |
| Дубль надсилання (той самий `clientRequestId`) | Повертається існуючий запис, без помилки |
| Видалення пов'язаної сутності | `ConflictError` з поясненням і пропозицією архівувати |
| Збій посеред багатокрокової операції | Відкат транзакції БД, повідомлення «Не вдалося зберегти, дані не змінено» |
| Несумісні одиниці під час об'єднання | Окремі рядки з позначкою, без помилки |
| Рецепт змінено/архівовано, але він у меню | Страва лишається, показується позначка; розрахунок бере актуальні інгредієнти |
| Неочікувана помилка сторінки | Error boundary, лог на сервері, загальне повідомлення без технічних деталей |
| Неочікувана помилка дії (збій сервера, мережа, втрачена сесія) | Форма чи панель лишається з введеним; повідомлення за видом збою |

- **Error boundaries (день 25):** `(app)/error.tsx` — помилка сторінки, навігація лишається; `app/error.tsx` — помилка layout застосунку (зокрема `requireUser()` без доступу до БД) і входу; `app/global-error.tsx` — помилка кореневого layout (власні `<html>`, шрифт, тема); `app/not-found.tsx` — невідома адреса. «Спробувати ще раз» викликає `retry` (заново запитує дані сервера), у `global-error` — перезавантажує сторінку.
- **Збій Server Action на клієнті (день 25):** `describeActionFailure(error, messages)` із `shared/result` визначає вид: `session` (401 proxy; посилання «Увійти» в новій вкладці, форма лишається), `outdated` (інша версія застосунку), `offline`, `server` (дія кинула виняток — «дані не змінено»), `no_response` (відповіді немає: чи збережено, невідомо, тож «дані не змінено» не пишемо). `null` — це `redirect()` дії, не збій. Форми показують його через `setError("root", { type: вид, message })` і `FormErrorMessage`, дії без форми — тим самим `FormErrorMessage` у відкритому діалозі чи панелі (toast під модальним вікном не натиснути), а зі сторінки — через `toastActionFailure`. `router.refresh()` після збою не викликаємо: якщо сервер недоступний, Next.js перезавантажить сторінку й введене зникне; список оновлюється, коли сервер відповів на повтор. Повтор створення операції безпечний завдяки `clientRequestId`; рахунки й категорії від дубля захищає унікальність назви (повтор після втраченої відповіді — помилка поля «назва вже є»).

- **Порушення обмежень БД → доменні помилки** (`shared/db`: `isUniqueViolation(error, індекс)`, `isForeignKeyViolation`, `isRecordNotFound`; Prisma 7 з адаптером pg повертає коди P2002 / P2003 / P2025, назву індексу — у `meta.driverAdapterError.cause.constraint.index`). Дубль назви → `ConflictError` з помилкою поля; FK `RESTRICT` під час видалення → `ConflictError` з `rule: "BR-15"`; запис не знайдено → `NotFoundError`.
- **Видалення рахунку (BR-15, день 9):** в одній транзакції БД — блокування рядка (`FOR UPDATE`), перевірка `accountHasTransactions` (з дня 12 — запит до Transaction за `accountId` або `toAccountId`), видалення. Останній рубіж — FK `RESTRICT` з Transaction.
- **Видалення категорії (BR-15, день 11):** так само в одній транзакції з `FOR UPDATE`; відмова (`ConflictError`), якщо є підкатегорії (зокрема архівні) або транзакції (`categoryHasTransactions` — з дня 12 запит до Transaction за `categoryId`; відмова з `rule: "BR-15"`).
- Логування: структуровані логи на сервері (`console` + рівні на старті; зовнішній сервіс — відкрите рішення TD-6). Суми та описи транзакцій не логуються повністю: неочікувані помилки дій журналює сам Next.js, а `toActionResult` перед тим прибирає з них значення даних (`redactErrorDetails`: `detail` PostgreSQL з усім рядком таблиці й аргументи запиту в помилці валідації Prisma).

## 11. Testing Strategy

| Рівень | Інструмент | Що покриваємо | Мета |
|---|---|---|---|
| Unit | Vitest | `shared/money`, `shared/units`, `shared/dates`, усі `domain/` (баланси, бюджети, цілі, розрахунок і об'єднання інгредієнтів, нестача з урахуванням Pantry, розклад регулярних платежів) | ≥ 90 % рядків доменного коду |
| Integration | Vitest + тестова PostgreSQL | Сервіси з БД: атомарність покупки, ідемпотентність, CHECK-обмеження, видалення пов'язаних сутностей, BR-2…BR-11 | Кожне BR має хоча б один тест |
| E2E | Playwright | Ключові сценарії з USER_FLOWS: вхід, дохід/витрата/переказ → баланс, бюджет, ціль, список покупок → транзакція, рецепт → меню → список → покупка, подорож (P1), Pantry (P1) | Desktop + мобільний viewport (375 px) |
| Статичні | ESLint, `tsc`, межі модулів | Імпорти між модулями, заборона `parseFloat` у грошових модулях | 0 помилок |

Правила:
- Нова бізнес-логіка без unit-тесту не вважається готовою.
- Баг у розрахунках спочатку відтворюється тестом, потім виправляється.
- Команди: `lint`, `typecheck`, `test` (`test:unit` — без БД), `test:e2e`, а також `format:check` і `build`; повний перелік і порядок перевірки — у [README.md](../README.md).
- E2E: `tests/e2e/*.spec.ts`, Chromium, два проєкти — `desktop` (1280×800) і `mobile` (375×812, touch); `locale: uk-UA`, `timezoneId: Europe/Kyiv`; послідовно (1 worker), бо всі тести працюють з одним користувачем і однією базою. Smoke-тест входу (день 6): без сесії → `/login?from=…`, API → 401, хибний пароль, вхід із поверненням, вихід (desktop — бічна панель, телефон — «Ще»). Обробка помилок (день 25, `errors.spec.ts`): збої імітує `page.route` / `setOffline` / `clearCookies`, без штучних помилок у коді; екрани `error.tsx` e2e не покриває (у `next dev` їх закриває overlay) — лише unit-тест розмітки й ручна перевірка продакшн-збірки. Сценарій фінансів (день 26, `finance-scenario.spec.ts`): рахунки → дохід → витрата → переказ → баланси рахунків, загальний баланс і підсумки місяця на Dashboard та в історії (з фільтром за рахунком); переказ не змінює загальний баланс, доходи й витрати (BR-2). Показники Dashboard — різниця до/після (база спільна), дати операцій задаються явно, біля півночі останнього дня місяця тест чекає нового місяця; свої дані сценарій прибирає в `afterEach` окремим процесом (`cleanup-finance-scenario.ts`, лише гілка `test`, лише його назви) — і тоді, коли тест упав.
- E2E на 375 px: курсор Playwright лишається на місці натиснутої кнопки, а toast з'являється знизу; поки над ним курсор, Sonner не запускає таймер закриття, і toast перекриває рядки нижче. Після збереження у висувній панелі, якщо далі тест натискає рядок списку, курсор відводять (`page.mouse.move(0, 0)`). Дотик toast не затримує. Перед повторним відкриттям тієї самої висувної панелі чекають, доки попередня закриється (`toBeHidden`).

## 12. Deployment Strategy

- **Середовища:** local (застосунок локально + гілка Neon `dev`; тести — гілка `test`, ADR 0002), production (гілка Neon `production`). Staging — за потреби (відкрите рішення).
- **Рекомендація за замовчуванням (TD-2):** Vercel (застосунок) + керований PostgreSQL (Neon, регіон EU). Альтернатива — Docker-образ на VPS з Postgres.
- **Міграції** в продакшні — `prisma migrate deploy` перед стартом нової версії.
- **Конфігурація** — лише змінні середовища; `.env.example` описує всі змінні.
- **CI** (коли з'явиться віддалений репозиторій): lint → typecheck → unit/integration → e2e на кожен push у головну гілку й PR.
- Реліз 1.0 — тиждень 16.

## 13. PWA Strategy (P1, тиждень 16)

- `manifest.webmanifest`: назва «LifeHub», українська, `display: standalone`, іконки 192/512 і maskable, кольори теми.
- Service Worker (Serwist або власний, рішення TD-4):
  - precache статичних ресурсів і оболонки застосунку;
  - network-first для сторінок із даними, з fallback-сторінкою «Немає з'єднання»;
  - без офлайн-мутацій і фонової синхронізації в 1.0.
- Встановлення на телефон (Android/iOS «На початковий екран»), перевірка Lighthouse PWA.
- Сесія та дані користувача не кешуються в SW надовго; після виходу кеш сторінок очищується.

## 14. AI Integration Strategy (P1, тиждень 16)

- **Опційність:** якщо `ANTHROPIC_API_KEY` не задано, розділ AI показує, що функція вимкнена; решта застосунку працює.
- **Лише за запитом:** немає фонових чи автоматичних викликів.
- **Серверний виклик:** Route Handler `api/ai/*` з перевіркою сесії; клієнт ніколи не бачить ключ. Модель задається змінною `AI_MODEL` (за замовчуванням — актуальна модель Claude Sonnet, наприклад `claude-sonnet-5-5`).
- **Контекст із системи, а не з пам'яті моделі:** сервер готує дані через публічні сервіси модулів (агрегати витрат за категоріями й місяцями, бюджети, цілі, список рецептів). Можливий варіант — tool use з набором **лише читаючих** інструментів (`get_month_summary`, `get_spending_by_category`, `list_recipes`…). Системна інструкція забороняє вигадувати цифри.
- **Мінімізація даних:** передаються агрегати й потрібні поля; без паролів, файлів і зайвих описів. Перед запитом користувач бачить, які дані підуть.
- **Пропозиції, що змінюють дані** (меню): модель повертає структурований JSON → Zod-валідація → перевірка, що рецепти існують → попередній перегляд → застосування лише після «Застосувати» через сервіси `food`.
- **Обмеження:** таймаут, ліміт запитів на день, ліміт токенів відповіді; зрозумілі повідомлення про помилки.
- Журнал AI-запитів (сценарій, час, токени, статус) — без вмісту даних.

## 15. Performance Considerations

- Агрегації в SQL з індексами (§7.3); жодних обчислень по всій таблиці транзакцій у JS.
- Пагінація історії транзакцій курсором (дата + id), 50 записів на сторінку, без OFFSET (день 16): порядок `date DESC, id DESC` (uuid v7 від Prisma Client: у межах дня — за часом внесення з точністю до мілісекунди, далі випадкові біти; порядок однозначний), курсор — рядок `YYYY-MM-DD_uuid` останнього показаного запису, наступна сторінка — `date < d OR (date = d AND id < id)`, береться на 1 запис більше, щоб знати про продовження. Підсумки днів сторінки — `groupBy (date, type)` за весь день, окремим запитом без транзакції (лише читання; зв'язки рядка Prisma вантажить паралельно, що в інтерактивній транзакції pg не підтримує). Окремий індекс `(date, id)` — за результатами перевірки дня 39. **Фільтри (день 20, FIN-7):** `HistoryFilters` (`from`/`to` — `IsoDate` включно, `accountId`, `categoryId`, `type`, `query`) — одна умова `historyFilterWhere` для сторінки, підсумків днів і `summary` (доходи й витрати всього відфільтрованого набору, лише на першій сторінці). Рахунок — `accountId` або `toAccountId` (переказ в обидва боки); категорія — вона сама або `category.parentId` (батьківська з підкатегоріями, PRODUCT §10.2); пошук — `ILIKE` (`contains`, `mode: insensitive`) за описом для кожного варіанта апострофа (`apostropheVariants`, `shared/lib`) з екрануванням `\`, `%`, `_` (Prisma `contains` їх не екранує). Стан — у URL сторінки `/finance`: `parseHistorySearchParams` розбирає кожен параметр окремо й ігнорує невалідні; Server Action наступної сторінки приймає ті самі фільтри строгою схемою `historyFiltersSchema` (невалідні — `ValidationError`). Пошук за описом — повний перегляд рядків, що пройшли інші умови; на 20 000 операцій прийнятно, індекс `pg_trgm` — якщо день 39 покаже потребу.
- Dashboard: віджети — окремі серверні компоненти з `Suspense`, паралельні запити.
- Уникати N+1: `include`/`select` у репозиторіях.
- Графіки й drag & drop — динамічний імпорт клієнтських компонентів.
- Фото рецептів — стиснення під час завантаження (максимум 1600 px), `next/image`.
- Кешування похідних показників не плануємо; якщо Dashboard стане повільнішим за 1 с на 20 000 транзакцій — спершу індекси й запити, потім кеш із тегами `revalidateTag`.

## 16. Backup and Data Export

- **Бекап БД:** щоденний автоматичний (засоби керованого Postgres або `pg_dump` за розкладом), зберігання ≥ 14 днів; щомісячна перевірка відновлення.
- **Експорт CSV (P1):** транзакції за період — UTF-8 з BOM, роздільник `;`, дати `ДД.ММ.РРРР`, суми `1234,56` (сумісно з Excel в українській локалі).
- **Повний експорт даних** (JSON усіх таблиць користувача) — тиждень 15, як захист від «замкнення» в продукті.
- **Файли** (фото, документи) — бекап зберігається разом зі сховищем (версії/копії на рівні провайдера).

## 17. Technical Risks

| Ризик | Наслідок | Запобігання |
|---|---|---|
| Помилки float у грошах | Неправильні баланси | `shared/money`, заборона `parseFloat` лінтером, тести |
| Межі місяця/тижня й часові пояси | Операція потрапляє не в той місяць | Тип DATE, `shared/dates` з `Europe/Kyiv`, тести опівночі |
| Подвійний облік (покупка, подорож, Pantry, цілі) | Завищені витрати | Єдиний реєстр, unique FK, integration-тести BR-2…BR-11 |
| Розмивання меж модулів | Складність змін | Публічні `index.ts`, ESLint-правила, рев'ю на тижневих перевірках |
| Складність одиниць вимірювання | Неправильні списки покупок | Обмежений набір одиниць, конвертація лише в межах розмірності, тести |
| Прив'язаність до Vercel/Neon | Міграція хостингу | Стандартні Postgres і Next.js, без вендорних API в домені |
| Розростання обсягу | Зрив 16 тижнів | Чіткі P0/P1/P2, нове — лише через оновлення MVP_SCOPE |
| AI вигадує цифри, вартість запитів | Хибні висновки, витрати | Дані з системи, ліміти, лише за запитом |
| Подвійне надсилання форм на повільній мережі | Дублі транзакцій | `clientRequestId` + unique-індекс |
| Server Actions як публічні ендпоінти | Несанкціонований доступ | Перевірка сесії в кожній action |

## 18. Open Technical Decisions

| # | Рішення | За замовчуванням | Коли вирішити |
|---|---|---|---|
| TD-1 | Спосіб входу: Auth.js Credentials, passkey чи magic link | **Вирішено:** Auth.js v5 Credentials + argon2id — [ADR 0003](decisions/0003-auth-credentials-argon2id.md) | ✅ День 5 |
| TD-2 | Хостинг: Vercel + Neon чи VPS + Docker | Vercel + Neon (EU) | До тижня 15 |
| TD-3 | Сховище файлів (фото рецептів, документи подорожей) | Vercel Blob або S3-сумісне; локально — диск | Тиждень 9, день 62 |
| TD-4 | Service Worker: Serwist чи власний | Serwist | Тиждень 16 |
| TD-5 | Межі модулів: `eslint-plugin-boundaries` чи `no-restricted-imports` | **Вирішено:** вбудоване `no-restricted-imports` з `regex`-шаблонами, без нової залежності (§3.3, «ESLint-правило меж») | ✅ День 27 |
| TD-6 | Моніторинг помилок у продакшні (Sentry тощо) | Без зовнішнього сервісу, лише логи хостингу | Тиждень 16 |
| TD-7 | Формат зберігання інструкції рецепта (простий текст чи список кроків) | Масив кроків (текст) | Тиждень 9 |
| TD-8 | Staging-середовище | Не потрібне для одного користувача; preview-деплої Vercel | Тиждень 15 |
| TD-9 | Next.js 16 `cacheComponents` + `partialPrefetching` (увімкнені шаблоном): лишити чи вимкнути | **Вирішено:** вимкнено, класичний динамічний рендеринг — [ADR 0001](decisions/0001-disable-cache-components.md) | ✅ День 3 |
| TD-10 | Керований блок «nextjs-agent-rules», який `next dev` дописує в `AGENTS.md`: прийняти в репозиторій чи вимкнути `agentRules: false` у `next.config.ts` | **Вирішено:** вимкнено (`agentRules: false` у `next.config.ts`); AGENTS.md лишається єдиним джерелом правил українською, а нагадування читати документацію Next.js з `node_modules/next/dist/docs/` — у розділі «Стек» AGENTS.md | ✅ День 7 |

Рішення фіксуються як ADR у `docs/decisions/NNNN-<назва>.md` (контекст, рішення, наслідки).

---

## Додаток A. Взаємодія Recipe, MealPlan, ShoppingList і Pantry

```
Recipe (servings = Sᵣ)
  └─ RecipeIngredient (product, qty, unit)
        │
MealPlanEntry (date, mealType, recipe, servings = Sₚ)
        │  1. scale: qty × Sₚ / Sᵣ
        ▼
IngredientNeed (product, qty, unit, sources[])
        │  2. normalize → base unit (g / ml / pcs)
        │  3. merge by (product, dimension), sum
        ▼
AggregatedNeed (product, dimension, totalBase)
        │  4. (P1) − Pantry available (same product & dimension, not expired)
        │  5. − «вже є вдома» (manual) ; shortage = max(0, need − available)
        ▼
Preview (редагується користувачем)
        │  6. confirm → shopping.addItemsFromMealPlan(listId, items, tx)
        ▼
ShoppingListItem (source = meal_plan)  ──(покупка)──►  Purchase + Transaction (+ PantryItem, P1)
```

- Кроки 1–5 — чисті функції в `food/domain` (+ `shared/units`), повністю покриті unit-тестами. I/O лише на вході (завантаження записів) і на кроці 6.
- Попередній перегляд нічого не пише в БД.
- Позиції списку — знімок: подальші зміни рецепта чи меню їх не змінюють.
- При додаванні в список: якщо є непридбана позиція з тим самим `productId` і сумісною розмірністю — кількість збільшується (після конвертації в одиницю наявної позиції), інакше — новий рядок.
- Оформлення покупки створює одну транзакцію (BR-6); додавання в Pantry не створює транзакцій (BR-11).

## Додаток B. Логіка об'єднання інгредієнтів

1. **Одиниці** описані в `shared/units` таблицею: `unit → { dimension, toBase }`:
   `g→(mass,1)`, `kg→(mass,1000)`, `ml→(volume,1)`, `l→(volume,1000)`, `tsp→(volume,5)`, `tbsp→(volume,15)`, `cup→(volume,250)`, `pcs→(count,1)`, `to_taste→(none,—)`.
2. **Нормалізація:** `base = qty × toBase` (Decimal).
3. **Ключ об'єднання:** `(productId, dimension)`. Різні розмірності одного продукту — різні рядки.
4. **Сума:** Σ base у межах ключа; `none` — не сумується, а збирає список джерел («за смаком: борщ, салат»).
5. **Показ:** для `mass` ≥ 1000 г → кг; для `volume` ≥ 1000 мл → л; інакше базова одиниця; округлення до 2 знаків для показу, обчислення — без округлення. Для `count` — округлення вгору до цілого для списку покупок (не можна купити 2,5 яйця), з позначкою.
6. **Нестача (P1):** `shortage = max(0, totalBase − pantryBase)`, де `pantryBase` — Σ неспливлих записів Pantry того самого продукту й розмірності.
7. **Крайові випадки:** кількість 0 або null (крім `to_taste`) — помилка валідації рецепта; невідома одиниця — помилка; продукт архівний — показується з позначкою; дуже малі кількості (< 0,01) — показуються як «< 0,01».
