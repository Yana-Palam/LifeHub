-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('income', 'expense', 'transfer');

-- CreateTable
CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "accountId" UUID NOT NULL,
    "toAccountId" UUID,
    "categoryId" UUID,
    "description" TEXT,
    "clientRequestId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_clientRequestId_key" ON "Transaction"("clientRequestId");

-- CreateIndex
CREATE INDEX "Transaction_date_idx" ON "Transaction"("date");

-- CreateIndex
CREATE INDEX "Transaction_accountId_date_idx" ON "Transaction"("accountId", "date");

-- CreateIndex
CREATE INDEX "Transaction_toAccountId_date_idx" ON "Transaction"("toAccountId", "date");

-- CreateIndex
CREATE INDEX "Transaction_categoryId_date_idx" ON "Transaction"("categoryId", "date");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Обмеження, яких Prisma не описує (TECHNICAL_PLAN §7.3). Дописано вручну. ──
-- Prisma не знає про ці CHECK і тригери й не намагається їх змінювати.

-- Сума завжди додатна, напрямок визначає тип (BR-12); верхня межа — 10 000 000 ₴
-- (MAX_AMOUNT_KOPECKS із shared/money).
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_amount_check"
  CHECK ("amount" > 0 AND "amount" <= 1000000000);

-- Поля за типом (BR-13, BR-14):
-- переказ — є рахунок «куди», відмінний від «звідки», категорії немає;
-- дохід і витрата — є категорія, рахунку «куди» немає.
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_type_check"
  CHECK (
    ("type" = 'transfer'
      AND "toAccountId" IS NOT NULL
      AND "categoryId" IS NULL
      AND "toAccountId" <> "accountId")
    OR
    ("type" IN ('income', 'expense')
      AND "categoryId" IS NOT NULL
      AND "toAccountId" IS NULL)
  );

-- Опис: NULL — без опису; порожній рядок не зберігається; до 500 символів.
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_description_check"
  CHECK ("description" IS NULL OR ("description" <> '' AND char_length("description") <= 500));

-- Категорія доходу/витрати — того самого типу, що й транзакція (BR-13).
-- CHECK не бачить інших рядків, тому — тригер. Неіснуюча категорія — помилка
-- зовнішнього ключа Transaction_categoryId_fkey. Переказ з категорією тригер пропускає:
-- його відхиляє Transaction_type_check (BEFORE-тригер спрацьовує раніше за CHECK).
CREATE FUNCTION "transaction_check_category_kind"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  category_kind "CategoryKind";
BEGIN
  IF NEW."categoryId" IS NOT NULL AND NEW."type" <> 'transfer' THEN
    -- FOR SHARE: тип категорії не змінять паралельно, доки ця транзакція не завершиться.
    SELECT "kind" INTO category_kind
    FROM "Category" WHERE "id" = NEW."categoryId" FOR SHARE;

    IF FOUND AND category_kind::text <> NEW."type"::text THEN
      RAISE EXCEPTION 'Категорія транзакції має бути того самого типу, що й транзакція (дохід або витрата)'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'Transaction_category_kind_check';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Transaction_category_kind_check"
  BEFORE INSERT OR UPDATE OF "type", "categoryId" ON "Transaction"
  FOR EACH ROW EXECUTE FUNCTION "transaction_check_category_kind"();

-- Тип категорії, яка вже є в транзакціях, не змінюється — інакше транзакції
-- опинилися б у категорії іншого типу (BR-13).
CREATE FUNCTION "category_check_kind_in_use"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."kind" <> OLD."kind"
     AND EXISTS (SELECT 1 FROM "Transaction" WHERE "categoryId" = NEW."id") THEN
    RAISE EXCEPTION 'Тип категорії, яка використовується в транзакціях, змінити не можна'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'Category_kind_in_use_check';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Category_kind_in_use_check"
  BEFORE UPDATE OF "kind" ON "Category"
  FOR EACH ROW EXECUTE FUNCTION "category_check_kind_in_use"();
