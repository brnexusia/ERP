-- Bloco 1: states are additive; existing data is never rewritten.
ALTER TYPE "SaleStage" ADD VALUE IF NOT EXISTS 'CANCELED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'CANCELED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';

ALTER TABLE "SalePayment" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "sale_payment_idempotency_unique"
  ON "SalePayment"("organizationId", "saleId", "idempotencyKey");

ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "canceledAt" TIMESTAMP(3);
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "canceledByUserId" TEXT;
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT;
ALTER TABLE "SalePayment" ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Sale_organizationId_stage_canceledAt_idx"
  ON "Sale"("organizationId", "stage", "canceledAt");
