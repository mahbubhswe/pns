-- Gateway charge added on top of the price and paid by the payer, kept apart
-- from the amount the society receives.
-- AlterTable
ALTER TABLE "PagePayment" ADD COLUMN "charge" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "paymentCharge" INTEGER NOT NULL DEFAULT 0;
