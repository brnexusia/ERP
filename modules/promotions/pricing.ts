import { Prisma, PromotionDraftKind } from "@prisma/client";

export type PromotionPricingRule = {
  id: string; name: string; kind: PromotionDraftKind;
  productId: string | null; categoryId: string | null;
  discountPercent: Prisma.Decimal | null;
  startsAt: Date | null; endsAt: Date | null; active: boolean;
};
export type PriceLine = {
  productId: string; categoryId: string;
  lineTotal: Prisma.Decimal;
};

function validFor(line: PriceLine, rule: PromotionPricingRule, at: Date): boolean {
  if (!rule.active || !rule.discountPercent || rule.discountPercent.lte(0) ||
      !rule.startsAt || !rule.endsAt || rule.startsAt > at || rule.endsAt < at) return false;
  return (rule.kind === "PRODUCT" && rule.productId === line.productId) ||
    (rule.kind === "CATEGORY" && rule.categoryId === line.categoryId);
}

/**
 * Non-stacking deterministic rules:
 * product rule wins over category, then highest percent, then stable id order.
 * One rounded discount per gross line; never reduce a positive line below R$0.01.
 */
export function applyPercentagePromotions(
  lines: PriceLine[], rules: PromotionPricingRule[], at: Date,
) {
  const details: Array<{
    promotionId: string; promotionName: string; productId: string;
    kind: "PRODUCT" | "CATEGORY"; percent: string; discountAmount: string;
  }> = [];
  let discount = new Prisma.Decimal(0);
  for (const line of lines) {
    const applicable = rules.filter((rule) => validFor(line, rule, at)).sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "PRODUCT" ? -1 : 1;
      const diff = b.discountPercent!.comparedTo(a.discountPercent!);
      return diff || a.id.localeCompare(b.id);
    });
    const rule = applicable[0];
    if (!rule || line.lineTotal.lte(0)) continue;
    const calculated = line.lineTotal.mul(rule.discountPercent!).div(100)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const amount = Prisma.Decimal.max(new Prisma.Decimal(0),
      Prisma.Decimal.min(calculated, line.lineTotal.sub("0.01")));
    if (amount.lte(0)) continue;
    discount = discount.add(amount);
    details.push({
      promotionId: rule.id, promotionName: rule.name,
      productId: line.productId, kind: rule.kind as "PRODUCT" | "CATEGORY",
      percent: rule.discountPercent!.toFixed(2), discountAmount: amount.toFixed(2),
    });
  }
  return { discountAmount: discount, details };
}
