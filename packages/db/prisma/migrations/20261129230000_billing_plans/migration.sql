-- Plan catalog (issue #71). Expand step only: one new table. Nothing existing is altered, so the
-- running API keeps working; until this runs, the new API sells the env price as before.

-- CreateTable
CREATE TABLE "BillingPlan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT,
    "paddlePriceId" TEXT NOT NULL,
    "paddleDiscountId" TEXT,
    "billingInterval" TEXT NOT NULL,
    "billingFrequency" INTEGER NOT NULL,
    "trialInterval" TEXT,
    "trialFrequency" INTEGER,
    "showOnPricing" BOOLEAN NOT NULL DEFAULT false,
    "pricingOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BillingPlan_paddlePriceId_key" ON "BillingPlan"("paddlePriceId");
