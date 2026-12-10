-- CreateEnum
CREATE TYPE "SellerCommissionStatus" AS ENUM ('PENDING', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PositioningSubscriptionStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- AlterTable
ALTER TABLE "BillingSettings" ADD COLUMN     "sellerCommissionPercent" DOUBLE PRECISION NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "BillingSettlement" ADD COLUMN     "chargesTotal" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "netAmount" DOUBLE PRECISION,
ADD COLUMN     "platformFeeAmount" DOUBLE PRECISION,
ADD COLUMN     "platformFeePercent" DOUBLE PRECISION,
ADD COLUMN     "sellerFeeAmount" DOUBLE PRECISION,
ADD COLUMN     "sellerFeePercent" DOUBLE PRECISION,
ADD COLUMN     "sellerUserId" TEXT;

-- AlterTable
ALTER TABLE "QuoteItem" ADD COLUMN     "netUnitPrice" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "SellerCommission" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "supplierCompanyId" TEXT NOT NULL,
    "sellerUserId" TEXT NOT NULL,
    "baseAmount" DOUBLE PRECISION NOT NULL,
    "ratePercent" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "SellerCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "markedPaidByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PositioningPlan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "priceMonthly" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "features" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PositioningPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PositioningSubscription" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "PositioningSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "priceMonthly" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "cancelledByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PositioningSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingCharge" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "periodCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "settlementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SellerCommission_requestId_key" ON "SellerCommission"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "SellerCommission_quoteId_key" ON "SellerCommission"("quoteId");

-- CreateIndex
CREATE INDEX "SellerCommission_supplierCompanyId_status_idx" ON "SellerCommission"("supplierCompanyId", "status");

-- CreateIndex
CREATE INDEX "SellerCommission_sellerUserId_status_idx" ON "SellerCommission"("sellerUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PositioningPlan_code_key" ON "PositioningPlan"("code");

-- CreateIndex
CREATE INDEX "PositioningSubscription_companyId_status_idx" ON "PositioningSubscription"("companyId", "status");

-- CreateIndex
CREATE INDEX "BillingCharge_settlementId_idx" ON "BillingCharge"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingCharge_companyId_periodCode_key" ON "BillingCharge"("companyId", "periodCode");

-- AddForeignKey
ALTER TABLE "SellerCommission" ADD CONSTRAINT "SellerCommission_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerCommission" ADD CONSTRAINT "SellerCommission_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerCommission" ADD CONSTRAINT "SellerCommission_supplierCompanyId_fkey" FOREIGN KEY ("supplierCompanyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerCommission" ADD CONSTRAINT "SellerCommission_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PositioningSubscription" ADD CONSTRAINT "PositioningSubscription_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PositioningSubscription" ADD CONSTRAINT "PositioningSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PositioningPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PositioningSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "BillingSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

