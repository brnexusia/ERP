-- Existing CHECK constraints from the original commercial/finance migrations
-- must recognize the new cancellation states; keep paidAt/settledAt intact.
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_stage_dates_consistent";
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_stage_dates_consistent" CHECK (
  ("stage" = 'QUOTE' AND "orderedAt" IS NULL AND "paidAt" IS NULL)
  OR ("stage" = 'ORDER' AND "orderedAt" IS NOT NULL AND "paidAt" IS NULL)
  OR ("stage" = 'PAID' AND "orderedAt" IS NOT NULL AND "paidAt" IS NOT NULL)
  OR ("stage" = 'CANCELED' AND "orderedAt" IS NOT NULL)
);

ALTER TABLE "SalePayment" DROP CONSTRAINT "SalePayment_status_settlement_consistent";
ALTER TABLE "SalePayment" ADD CONSTRAINT "SalePayment_status_settlement_consistent" CHECK (
  ("status" = 'PENDING' AND "settledAt" IS NULL AND "refundedAt" IS NULL)
  OR ("status" = 'PAID' AND "settledAt" IS NOT NULL AND "refundedAt" IS NULL)
  OR ("status" = 'CANCELED' AND "settledAt" IS NULL AND "refundedAt" IS NULL)
  OR ("status" = 'REFUNDED' AND "settledAt" IS NOT NULL AND "refundedAt" IS NOT NULL)
);

ALTER TABLE "AccountPayable" DROP CONSTRAINT "AccountPayable_paid_state_consistent";
ALTER TABLE "AccountPayable" ADD CONSTRAINT "AccountPayable_paid_state_consistent" CHECK (
  ("status" = 'PAID' AND "paidAt" IS NOT NULL)
  OR ("status" IN ('PENDING', 'CANCELED') AND "paidAt" IS NULL)
);
ALTER TABLE "AccountPayable" DROP CONSTRAINT "AccountPayable_amount_positive";
ALTER TABLE "AccountPayable" ADD CONSTRAINT "AccountPayable_amount_positive" CHECK (
  "amount" > 0 OR ("amount" = 0 AND "status" = 'CANCELED')
);

-- Original inline commission amount > 0 check predated cancellation.
ALTER TABLE "CommissionClosing" DROP CONSTRAINT "CommissionClosing_amount_check";
ALTER TABLE "CommissionClosing" ADD CONSTRAINT "CommissionClosing_amount_nonnegative"
  CHECK ("amount" >= 0);
