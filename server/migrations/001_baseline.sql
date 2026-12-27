-- Version 1: the schema as it already exists in production (it was created by
-- `prisma db push`). Everything here is "create if missing", so running it on
-- an existing database changes nothing, and on an empty one it builds the lot.
-- Table and column names match prisma/schema.prisma exactly.

CREATE TABLE IF NOT EXISTS "User" (
    "id"          SERIAL NOT NULL,
    "email"       TEXT NOT NULL,
    "password"    TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "role"        TEXT NOT NULL,
    "phone"       TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RFQ" (
    "id"               SERIAL NOT NULL,
    "title"            TEXT NOT NULL,
    "description"      TEXT NOT NULL,
    "category"         TEXT NOT NULL,
    "quantity"         INTEGER NOT NULL,
    "unit"             TEXT NOT NULL,
    "deliveryLocation" TEXT NOT NULL,
    "deadline"         TIMESTAMP(3) NOT NULL,
    "targetBudget"     DOUBLE PRECISION,
    "status"           TEXT NOT NULL DEFAULT 'OPEN',
    "buyerId"          INTEGER NOT NULL,
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RFQ_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Quotation" (
    "id"           SERIAL NOT NULL,
    "rfqId"        INTEGER NOT NULL,
    "supplierId"   INTEGER NOT NULL,
    "price"        DOUBLE PRECISION NOT NULL,
    "deliveryDays" INTEGER NOT NULL,
    "validUntil"   TIMESTAMP(3),
    "notes"        TEXT NOT NULL,
    "status"       TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Notification" (
    "id"        SERIAL NOT NULL,
    "userId"    INTEGER NOT NULL,
    "title"     TEXT NOT NULL,
    "message"   TEXT NOT NULL,
    "type"      TEXT NOT NULL,
    "read"      BOOLEAN NOT NULL DEFAULT false,
    "link"      TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_rfqId_supplierId_key" ON "Quotation"("rfqId", "supplierId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RFQ_buyerId_fkey' AND conrelid = '"RFQ"'::regclass) THEN
        ALTER TABLE "RFQ" ADD CONSTRAINT "RFQ_buyerId_fkey"
            FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Quotation_rfqId_fkey' AND conrelid = '"Quotation"'::regclass) THEN
        ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_rfqId_fkey"
            FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Quotation_supplierId_fkey' AND conrelid = '"Quotation"'::regclass) THEN
        ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_supplierId_fkey"
            FOREIGN KEY ("supplierId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Notification_userId_fkey' AND conrelid = '"Notification"'::regclass) THEN
        ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
