-- Existing promotion drafts remain inert until explicitly configured and activated.
ALTER TABLE "PromotionDraft"
 ADD COLUMN "discountPercent" DECIMAL(5,2),
 ADD COLUMN "startsAt" TIMESTAMP(3),
 ADD COLUMN "endsAt" TIMESTAMP(3),
 ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "PromotionDraft"
 ADD CONSTRAINT "promotion_discount_percentage_valid"
 CHECK ("discountPercent" IS NULL OR ("discountPercent" > 0 AND "discountPercent" < 100)),
 ADD CONSTRAINT "promotion_window_consistent"
 CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "startsAt" <= "endsAt"),
 ADD CONSTRAINT "promotion_activation_requires_rule"
 CHECK (NOT "active" OR ("kind" IN ('PRODUCT','CATEGORY')
     AND "discountPercent" IS NOT NULL AND "startsAt" IS NOT NULL AND "endsAt" IS NOT NULL));

CREATE INDEX "PromotionDraft_active_window_idx" ON "PromotionDraft"
 ("organizationId", "active", "startsAt", "endsAt");

ALTER TABLE "Sale" ADD COLUMN "promotionDiscountAmount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "promotionDetails" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_promotionDiscountAmount_nonnegative"
 CHECK ("promotionDiscountAmount" >= 0);
