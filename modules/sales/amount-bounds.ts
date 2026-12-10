import { Prisma } from "@prisma/client";

export const MAX_SALE_AMOUNT = new Prisma.Decimal("999999999999.99");
export const MAX_SALE_QUANTITY = new Prisma.Decimal("99999999999.999");

/** Exact Decimal checks for PostgreSQL DECIMAL(14,2) and DECIMAL(14,3). */
export function getSaleAmountLimitError(
  productName: string, quantity: Prisma.Decimal, price: Prisma.Decimal,
): string | null {
  if (quantity.gt(MAX_SALE_QUANTITY)) {
    return `Produto ${productName}: quantidade acumulada excede 99.999.999.999,999 unidades. Reduza a quantidade.`;
  }
  if (price.mul(quantity).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).gt(MAX_SALE_AMOUNT)) {
    return `Produto ${productName}: quantidade × preço excede o limite monetário de R$ 999.999.999.999,99. Reduza a quantidade ou o preço.`;
  }
  return null;
}
