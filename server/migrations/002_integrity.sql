-- Version 2: indexes for the list and dashboard queries, and database-level
-- rules that back up the checks in the API.

-- Statuses used to be free text and the update route accepted any value. Put
-- anything unexpected on a known state before the rules are added.
UPDATE "RFQ" SET "status" = 'CLOSED' WHERE "status" NOT IN ('OPEN', 'CLOSED', 'AWARDED');
UPDATE "Quotation" SET "status" = 'PENDING' WHERE "status" NOT IN ('PENDING', 'ACCEPTED', 'REJECTED');

-- Indexes (names follow Prisma's convention so prisma/schema.prisma matches).
CREATE INDEX IF NOT EXISTS "RFQ_status_createdAt_idx" ON "RFQ"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "RFQ_buyerId_idx"          ON "RFQ"("buyerId");
CREATE INDEX IF NOT EXISTS "RFQ_category_idx"         ON "RFQ"("category");
CREATE INDEX IF NOT EXISTS "Quotation_supplierId_idx" ON "Quotation"("supplierId");
CREATE INDEX IF NOT EXISTS "Notification_userId_read_idx" ON "Notification"("userId", "read");

-- Rules. NOT VALID applies them to every new or changed row without scanning
-- old rows, so a stray historic value cannot stop the deployment.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_role_known' AND conrelid = '"User"'::regclass) THEN
        ALTER TABLE "User" ADD CONSTRAINT "User_role_known" CHECK ("role" IN ('BUYER', 'SUPPLIER')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RFQ_status_known' AND conrelid = '"RFQ"'::regclass) THEN
        ALTER TABLE "RFQ" ADD CONSTRAINT "RFQ_status_known" CHECK ("status" IN ('OPEN', 'CLOSED', 'AWARDED')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RFQ_quantity_positive' AND conrelid = '"RFQ"'::regclass) THEN
        ALTER TABLE "RFQ" ADD CONSTRAINT "RFQ_quantity_positive" CHECK ("quantity" > 0) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RFQ_targetBudget_positive' AND conrelid = '"RFQ"'::regclass) THEN
        ALTER TABLE "RFQ" ADD CONSTRAINT "RFQ_targetBudget_positive" CHECK ("targetBudget" IS NULL OR "targetBudget" > 0) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Quotation_status_known' AND conrelid = '"Quotation"'::regclass) THEN
        ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_status_known" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'REJECTED')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Quotation_price_positive' AND conrelid = '"Quotation"'::regclass) THEN
        ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_price_positive" CHECK ("price" > 0) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Quotation_deliveryDays_positive' AND conrelid = '"Quotation"'::regclass) THEN
        ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_deliveryDays_positive" CHECK ("deliveryDays" > 0) NOT VALID;
    END IF;
END $$;

-- One accepted quotation per RFQ. The API enforces this inside the accept
-- transaction; the index makes the database refuse a second one too. Earlier
-- versions allowed several accepted quotations, so the index is only created
-- when no RFQ in the data already has more than one.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "Quotation" WHERE "status" = 'ACCEPTED' GROUP BY "rfqId" HAVING COUNT(*) > 1
    ) THEN
        CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_one_accepted_per_rfq"
            ON "Quotation"("rfqId") WHERE "status" = 'ACCEPTED';
    END IF;
END $$;
