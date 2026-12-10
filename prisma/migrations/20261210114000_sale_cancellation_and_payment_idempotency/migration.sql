-- Bloco 1: states are additive; existing data is never rewritten.
ALTER TYPE "SaleStage" ADD VALUE IF NOT EXISTS 'CANCELED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'CANCELED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';

ALTER TABLE "SalePayment" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "sale_payment_idempotency_unique"
  ON "SalePayment"("organizationId", "saleId", "idempotencyKey");
