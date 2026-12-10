import assert from "node:assert/strict";
import { Prisma, PromotionDraftKind } from "@prisma/client";
import { applyPercentagePromotions, type PromotionPricingRule } from "../modules/promotions/pricing";

const D = (value: string) => new Prisma.Decimal(value);
const now = new Date("2026-12-10T15:00:00.000Z");
const rule = (id: string, kind: PromotionDraftKind, discountPercent: string,
  options: Partial<PromotionPricingRule> = {}): PromotionPricingRule => ({
  id, name: id, kind, productId: kind === "PRODUCT" ? "product1" : null,
  categoryId: kind === "CATEGORY" ? "category1" : null,
  discountPercent: D(discountPercent),
  startsAt: new Date("2026-12-09T03:00:00.000Z"),
  endsAt: new Date("2026-12-11T02:59:59.999Z"),
  active: true, ...options,
});
const product = { productId: "product1", categoryId: "category1", lineTotal: D("100.00") };
const category = rule("category", PromotionDraftKind.CATEGORY, "50");
const product20 = rule("product20", PromotionDraftKind.PRODUCT, "20");
const result = applyPercentagePromotions([product], [category, product20], now);
assert.equal(result.discountAmount.toFixed(2), "20.00", "Produto tem precedência sobre categoria.");
assert.equal(result.details[0].promotionId, "product20");
const higher = rule("product30", PromotionDraftKind.PRODUCT, "30");
assert.equal(applyPercentagePromotions([product], [category, product20, higher], now)
  .discountAmount.toFixed(2), "30.00");
const expired = rule("expired", PromotionDraftKind.PRODUCT, "80", {
  endsAt: new Date("2026-12-10T14:59:59.999Z"),
});
const disabled = rule("disabled", PromotionDraftKind.PRODUCT, "80", { active: false });
assert.equal(applyPercentagePromotions([product], [expired, disabled, category], now)
  .discountAmount.toFixed(2), "50.00");
assert.equal(applyPercentagePromotions([product], [category], category.endsAt!)
  .discountAmount.toFixed(2), "50.00", "Fim inclusivo.");
assert.equal(applyPercentagePromotions([product], [category], new Date("2026-12-11T03:00:00Z"))
  .discountAmount.toFixed(2), "0.00");
const tiny = { ...product, lineTotal: D("0.01") };
assert.equal(applyPercentagePromotions([tiny], [higher], now)
  .discountAmount.toFixed(2), "0.00", "Desconto não pode gerar total negativo/zero.");
assert.equal(applyPercentagePromotions([product, product], [product20], now)
  .discountAmount.toFixed(2), "40.00");
console.log("Promoções: prioridade, não cumulatividade, vigência e arredondamento validados.");
