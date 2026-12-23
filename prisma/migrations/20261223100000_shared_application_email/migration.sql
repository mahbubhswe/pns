-- Shared application emails (e.g. the office helper) may hold many applications.
-- "email" stops being unique; "emailUnique" (= email, null for shared emails)
-- keeps every other member email unique in the database.

-- DropIndex
DROP INDEX "User_email_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN "emailUnique" TEXT;

-- Backfill: every existing member keeps their email unique.
UPDATE "User" SET "emailUnique" = "email";

-- CreateIndex
CREATE UNIQUE INDEX "User_emailUnique_key" ON "User"("emailUnique");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");
