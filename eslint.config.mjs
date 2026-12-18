import { builtinModules } from "node:module";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Шаблони меж модулів для no-restricted-imports (TECHNICAL_PLAN §3.3, TD-5).
// Перевіряють статичні import / export … from; vi.mock() і динамічний import() не перевіряються.

/** Модуль → інший модуль лише через index.ts; свій модуль — відносними шляхами. */
const MODULE_PATTERNS = [
  {
    regex: "^@/modules/[^/]+/.+",
    message:
      "Інший модуль — лише через його index.ts (@/modules/<модуль>); файли свого модуля — відносним шляхом (TECHNICAL_PLAN §3.3).",
  },
  {
    regex: "^(\\.\\./){2,}",
    message:
      "Відносний шлях виходить за межі модуля: інший модуль — через @/modules/<модуль>, спільне — через @/shared (TECHNICAL_PLAN §3.3).",
  },
];

/** Файли в корені модуля (index.ts) виходять у чужий модуль уже одним «../». */
const MODULE_ROOT_PATTERN = {
  regex: "^\\.\\./",
  message:
    "Файл у корені модуля не імпортує відносним шляхом поза модулем: інший модуль — через @/modules/<модуль>, спільне — через @/shared (TECHNICAL_PLAN §3.3).",
};

/** Prisma — лише в repository/ (і shared/db): сервіси, дії, схеми, компоненти й domain — без неї. */
const PRISMA_PATTERN = {
  regex: "^(@/generated/|@prisma/)",
  message: "Prisma — лише в repository/ модуля; тип клієнта — з @/shared/db (TECHNICAL_PLAN §3.3).",
};

/** Вбудовані модулі Node без префікса «node:» (fs, path, crypto…) — для DOMAIN_PATTERN. */
const NODE_BUILTINS = builtinModules
  .filter((name) => !name.startsWith("_") && !name.includes("/"))
  .join("|");

/** domain/ — чисті функції без I/O (TECHNICAL_PLAN §3.3, AGENTS.md). */
const DOMAIN_PATTERN = {
  regex: `^(@/shared/(db|auth|ui|hooks)(/|$)|next(/|$)|react(-dom)?(/|$)|server-only$|node:|(${NODE_BUILTINS})(/|$)|\\.\\.(/index)?$|\\.\\./(repository|services|actions|components|index)(/|$))`,
  message:
    "domain/ — чисті функції без I/O: без БД, сесії, React, Next.js, модулів Node і без свого index.ts, repository/services/actions/components (TECHNICAL_PLAN §3.3).",
};

/**
 * src/app, proxy і сид: модуль — через index.ts, компоненти — напряму з файлів (TECHNICAL_PLAN §4).
 * Шлях — аліасом або відносним (`../modules/…`, `./modules/…`, `../src/modules/…`); «..» після
 * назви модуля (`components/../services`) теж заборонено.
 */
const APP_PATTERNS = [
  {
    regex: "^(@/|(\\.\\.?/)+(src/)?)modules/[^/]+/(?!components/).+",
    message:
      "Модуль — лише через його index.ts (@/modules/<модуль>); напряму дозволено тільки components/ (TECHNICAL_PLAN §4).",
  },
  {
    regex: "^(@/|(\\.\\.?/)+(src/)?)modules/[^/]+/.*(^|/)\\.\\.(/|$)",
    message:
      "Шлях у модуль без «..»: модуль — через index.ts, компоненти — напряму (TECHNICAL_PLAN §4).",
  },
];

/** shared не залежить від модулів і застосунку (TECHNICAL_PLAN §3.3). */
const SHARED_PATTERN = {
  regex: "^(@/(modules|app)|(\\.\\./)+(modules|app))(/|$)",
  message:
    "src/shared не імпортує модулі й src/app: передавай залежність параметром або слотом (TECHNICAL_PLAN §3.3).",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Гроші — лише цілі копійки через shared/money (TECHNICAL_PLAN §9.1, §11, §17).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "parseFloat", message: "Для сум — parseUah із @/shared/money." },
      ],
      "no-restricted-properties": [
        "error",
        ...["Number", "globalThis", "window", "self"].map((object) => ({
          object,
          property: "parseFloat",
          message: "Для сум — parseUah із @/shared/money.",
        })),
      ],
    },
  },
  {
    files: ["src/shared/money/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.type='Identifier'][callee.name='Number']",
          message: "Number() для сум заборонено: лише цілочисельний розбір і toKopecks.",
        },
        {
          selector: "NewExpression[callee.type='Identifier'][callee.name='Number']",
          message: "Number() для сум заборонено: лише цілочисельний розбір і toKopecks.",
        },
      ],
    },
  },
  // Межі модулів (TECHNICAL_PLAN §3.3, §4, TD-5). Налаштування одного правила в кількох блоках
  // не зливаються — останній блок для файлу перекриває попередні, тому шаблони зібрано вище,
  // а кожен блок отримує повний набір для своїх файлів. tests/ правило не перевіряє: integration-тести
  // свідомо імпортують repository/ і actions/ напряму (§3.3).
  {
    files: ["src/modules/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: MODULE_PATTERNS }] },
  },
  {
    files: ["src/modules/*/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...MODULE_PATTERNS, MODULE_ROOT_PATTERN, PRISMA_PATTERN] },
      ],
    },
  },
  {
    files: ["src/modules/*/{services,actions,schemas,components}/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...MODULE_PATTERNS, PRISMA_PATTERN] }],
    },
  },
  {
    files: ["src/modules/*/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...MODULE_PATTERNS, PRISMA_PATTERN, DOMAIN_PATTERN] },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}", "src/*.{ts,tsx}", "prisma/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: APP_PATTERNS }] },
  },
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [SHARED_PATTERN] }] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Згенерований Prisma Client
    "src/generated/**",
    // Звіти й артефакти Playwright (у .gitignore)
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
  ]),
]);

export default eslintConfig;
