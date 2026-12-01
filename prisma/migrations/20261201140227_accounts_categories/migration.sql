-- CreateEnum
CREATE TYPE "AccountKind" AS ENUM ('cash', 'bank', 'savings');

-- CreateEnum
CREATE TYPE "CategoryKind" AS ENUM ('income', 'expense');

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AccountKind" NOT NULL,
    "openingBalance" INTEGER NOT NULL DEFAULT 0,
    "openingDate" DATE NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "CategoryKind" NOT NULL,
    "parentId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Category_parentId_idx" ON "Category"("parentId");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Обмеження, яких Prisma не описує (TECHNICAL_PLAN §7.3). Дописано вручну. ──
-- Prisma не знає про ці CHECK, тригер і індекси з виразами й не намагається їх змінювати.

-- Назва: без пробілів по краях (обрізає сервіс), не порожня, до 100 символів.
ALTER TABLE "Account" ADD CONSTRAINT "Account_name_check"
  CHECK ("name" = btrim("name") AND "name" <> '' AND char_length("name") <= 100);
ALTER TABLE "Category" ADD CONSTRAINT "Category_name_check"
  CHECK ("name" = btrim("name") AND "name" <> '' AND char_length("name") <= 100);

-- Початковий баланс: модуль ≤ 10 000 000 ₴ (MAX_AMOUNT_KOPECKS із shared/money); від'ємний дозволено.
ALTER TABLE "Account" ADD CONSTRAINT "Account_openingBalance_check"
  CHECK ("openingBalance" BETWEEN -1000000000 AND 1000000000);

-- Категорія не може бути батьком сама собі.
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_check"
  CHECK ("parentId" <> "id");

-- Назва рахунку унікальна серед неархівних без урахування регістру
-- (lower() коректний для кирилиці: БД з провайдером builtin, C.UTF-8).
CREATE UNIQUE INDEX "Account_name_active_key" ON "Account" (lower("name"))
  WHERE "archivedAt" IS NULL;

-- Назва категорії унікальна серед неархівних сусідів: той самий тип і той самий батько
-- (верхній рівень — COALESCE, бо NULL у звичайному унікальному індексі не порівнюються).
CREATE UNIQUE INDEX "Category_name_active_key" ON "Category" (
  "kind",
  COALESCE("parentId", '00000000-0000-0000-0000-000000000000'::uuid),
  lower("name")
) WHERE "archivedAt" IS NULL;

-- Ієрархія категорій (FIN-5, Q8): CHECK не бачить інших рядків, тому — тригер.
-- 1) батько — категорія верхнього рівня (не глибше 2 рівнів);
-- 2) підкатегорія має той самий тип, що й батько;
-- 3) категорію з підкатегоріями не можна зробити підкатегорією;
-- 4) тип категорії з підкатегоріями не змінюється.
-- Неіснуючий батько — помилка зовнішнього ключа Category_parentId_fkey.
CREATE FUNCTION "category_check_hierarchy"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_kind "CategoryKind";
  parent_parent_id UUID;
BEGIN
  IF NEW."parentId" IS NOT NULL THEN
    -- FOR SHARE: батька не змінять паралельно, доки ця транзакція не завершиться.
    SELECT "kind", "parentId" INTO parent_kind, parent_parent_id
    FROM "Category" WHERE "id" = NEW."parentId" FOR SHARE;

    IF FOUND THEN
      IF parent_parent_id IS NOT NULL THEN
        RAISE EXCEPTION 'Категорії мають не більше двох рівнів: батьківська категорія сама є підкатегорією'
          USING ERRCODE = 'check_violation', CONSTRAINT = 'Category_hierarchy_check';
      END IF;
      IF parent_kind <> NEW."kind" THEN
        RAISE EXCEPTION 'Підкатегорія має бути того самого типу, що й батьківська категорія'
          USING ERRCODE = 'check_violation', CONSTRAINT = 'Category_hierarchy_check';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND (NEW."parentId" IS NOT NULL OR NEW."kind" <> OLD."kind")
     AND EXISTS (SELECT 1 FROM "Category" WHERE "parentId" = NEW."id") THEN
    RAISE EXCEPTION 'Категорію з підкатегоріями не можна зробити підкатегорією чи змінити її тип'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'Category_hierarchy_check';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Category_hierarchy_check"
  BEFORE INSERT OR UPDATE OF "parentId", "kind" ON "Category"
  FOR EACH ROW EXECUTE FUNCTION "category_check_hierarchy"();
