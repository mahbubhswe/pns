-- Event cards: card templates, event details on payment pages, card links and gate check-in.
CREATE TABLE "CardTemplate" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "background" TEXT,
    "width" INTEGER NOT NULL DEFAULT 1200,
    "height" INTEGER NOT NULL DEFAULT 750,
    "fields" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CardTemplate_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "PaymentPage"
    ADD COLUMN "category" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "eventDate" TIMESTAMP(3),
    ADD COLUMN "venue" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "cardTemplateId" INTEGER;

ALTER TABLE "PagePayment"
    ADD COLUMN "cardToken" TEXT,
    ADD COLUMN "checkedInAt" TIMESTAMP(3),
    ADD COLUMN "checkedInById" INTEGER;

CREATE INDEX "PaymentPage_category_idx" ON "PaymentPage"("category");
CREATE UNIQUE INDEX "PagePayment_cardToken_key" ON "PagePayment"("cardToken");

ALTER TABLE "PaymentPage" ADD CONSTRAINT "PaymentPage_cardTemplateId_fkey"
    FOREIGN KEY ("cardTemplateId") REFERENCES "CardTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
