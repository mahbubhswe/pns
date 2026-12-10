-- Payment pages: admin-built collection pages (events, dues, donations) and their payments.
CREATE TABLE "PaymentPage" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "coverImage" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "options" JSONB NOT NULL,
    "fields" JSONB NOT NULL,
    "allowQuantity" BOOLEAN NOT NULL DEFAULT true,
    "membersOnly" BOOLEAN NOT NULL DEFAULT false,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "closesAt" TIMESTAMP(3),
    "maxQuantity" INTEGER,
    "thankYou" TEXT NOT NULL DEFAULT '',
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentPage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PagePayment" (
    "id" SERIAL NOT NULL,
    "pageId" INTEGER NOT NULL,
    "ref" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "memberId" INTEGER,
    "items" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "tranId" TEXT,
    "valId" TEXT,
    "channel" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagePayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentPage_slug_key" ON "PaymentPage"("slug");
CREATE UNIQUE INDEX "PagePayment_ref_key" ON "PagePayment"("ref");
CREATE UNIQUE INDEX "PagePayment_tranId_key" ON "PagePayment"("tranId");
CREATE INDEX "PagePayment_pageId_status_idx" ON "PagePayment"("pageId", "status");

ALTER TABLE "PagePayment" ADD CONSTRAINT "PagePayment_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "PaymentPage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
