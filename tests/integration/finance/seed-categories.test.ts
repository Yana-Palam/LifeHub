// Сид стартових категорій (roadmap, день 8; TECHNICAL_PLAN §7.4): ідемпотентний,
// двічі запущений сид не дублює дані.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  countStarterCategories,
  seedStarterCategories,
  STARTER_CATEGORIES,
} from "@/modules/finance";
import { db } from "@/shared/db";

import { resetDatabase } from "../reset-database";
import { getTestDatabaseUrl } from "../test-database-url";

const STARTER_COUNT = countStarterCategories();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("seedStarterCategories", () => {
  it("у порожню БД додає весь набір: 2 рівні, підкатегорії того самого типу, порядок", async () => {
    await expect(seedStarterCategories(db)).resolves.toEqual({
      status: "created",
      count: STARTER_COUNT,
    });

    const all = await db.category.findMany({
      include: { parent: { select: { kind: true, parentId: true } } },
    });
    expect(all).toHaveLength(STARTER_COUNT);
    expect(all.every((category) => category.archivedAt === null)).toBe(true);
    for (const category of all) {
      if (!category.parent) continue;
      expect(category.parent.parentId).toBeNull();
      expect(category.parent.kind).toBe(category.kind);
    }

    for (const kind of ["expense", "income"] as const) {
      const top = await db.category.findMany({
        where: { kind, parentId: null },
        orderBy: { sortOrder: "asc" },
        include: { children: { orderBy: { sortOrder: "asc" } } },
      });
      expect(top.map((category) => category.name)).toEqual(
        STARTER_CATEGORIES[kind].map((category) => category.name),
      );
      for (const [index, category] of top.entries()) {
        expect(category.children.map((child) => child.name)).toEqual(
          STARTER_CATEGORIES[kind][index].children ?? [],
        );
      }
    }
  });

  it("повторний запуск нічого не додає й не змінює", async () => {
    await seedStarterCategories(db);
    const before = await db.category.findMany({ orderBy: { id: "asc" } });

    await expect(seedStarterCategories(db)).resolves.toEqual({
      status: "skipped",
      existing: STARTER_COUNT,
    });
    expect(await db.category.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  });

  it("перейменовану й заархівовану стартову категорію не повертає", async () => {
    await seedStarterCategories(db);
    const groceries = await db.category.findFirstOrThrow({ where: { name: "Продукти" } });
    await db.category.update({ where: { id: groceries.id }, data: { name: "Їжа" } });
    const taxi = await db.category.findFirstOrThrow({ where: { name: "Таксі" } });
    await db.category.update({ where: { id: taxi.id }, data: { archivedAt: new Date() } });

    await expect(seedStarterCategories(db)).resolves.toMatchObject({ status: "skipped" });
    expect(await db.category.count({ where: { name: "Продукти" } })).toBe(0);
    expect(await db.category.count({ where: { name: "Таксі" } })).toBe(1);
    expect(await db.category.count()).toBe(STARTER_COUNT);
  });

  it("якщо користувач уже має свої категорії — стартовий набір не додається", async () => {
    await db.category.create({ data: { name: "Моя категорія", kind: "expense" } });
    await expect(seedStarterCategories(db)).resolves.toEqual({ status: "skipped", existing: 1 });
    expect(await db.category.count()).toBe(1);
  });

  it("помилка посередині — відкат усього набору", async () => {
    const broken = {
      expense: [{ name: "Перша" }, { name: " з пробілом " }],
      income: [{ name: "Третя" }],
    };
    await expect(seedStarterCategories(db, broken)).rejects.toThrow();
    expect(await db.category.count()).toBe(0);
  });

  it("два одночасні запуски створюють набір один раз", async () => {
    const results = await Promise.all([seedStarterCategories(db), seedStarterCategories(db)]);
    expect(results.map((result) => result.status).sort()).toEqual(["created", "skipped"]);
    expect(await db.category.count()).toBe(STARTER_COUNT);
  });
});

describe("prisma/seed.ts (npm run db:seed)", () => {
  // Справжній скрипт сиду в окремому процесі (як `prisma db seed`) — проти гілки `test`.
  function runSeed(): string {
    const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");
    return execFileSync(process.execPath, [tsxCli, "prisma/seed.ts"], {
      env: {
        ...process.env,
        DATABASE_URL: getTestDatabaseUrl(),
        AUTH_USER_EMAIL: "seed@lifehub.test",
        AUTH_USER_PASSWORD: "пароль-для-сиду-1",
      },
      encoding: "utf8",
    });
  }

  it("двічі запущений сид не дублює ні користувача, ні категорій", async () => {
    expect(runSeed()).toContain(`Стартові категорії створено: ${STARTER_COUNT}.`);
    const users = await db.user.findMany({ orderBy: { id: "asc" } });
    const categories = await db.category.findMany({ orderBy: { id: "asc" } });
    expect(users).toHaveLength(1);
    expect(categories).toHaveLength(STARTER_COUNT);

    const second = runSeed();
    expect(second).toContain("Користувач уже існує, змін немає.");
    expect(second).toContain("стартовий набір не додавався");
    expect(await db.user.findMany({ orderBy: { id: "asc" } })).toEqual(users);
    expect(await db.category.findMany({ orderBy: { id: "asc" } })).toEqual(categories);
  }, 120_000);
});
