import { Prisma } from "@prisma/client";
import type { ClientAccessContext } from "@/modules/clients/service";
import { SaleRuleError } from "@/modules/sales/service";

type Tx = Prisma.TransactionClient;
type Item = { productId: string; productName: string; quantity: Prisma.Decimal };
type Direction = "DEBIT" | "RESTORE";

function asDecimal(value: Prisma.Decimal): string {
  return value.toFixed(3);
}

/**
 * Inventory changes are in the SAME serializable transaction as order status.
 * Group lines by product so multiple lines cannot bypass available-stock checks.
 * Existing manual adjustments are recorded in the same audit history stream.
 */
export async function moveSaleStock(
  tx: Tx, context: Pick<ClientAccessContext, "organizationId" | "userId">,
  saleId: string, items: Item[], direction: Direction,
) {
  const quantities = new Map<string, { name: string; quantity: Prisma.Decimal }>();
  for (const item of items) {
    const current = quantities.get(item.productId);
    quantities.set(item.productId, {
      name: item.productName,
      quantity: (current?.quantity ?? new Prisma.Decimal(0)).add(item.quantity),
    });
  }
  const ids = [...quantities.keys()].sort();
  const stocks = await tx.productStock.findMany({
    where: { organizationId: context.organizationId, productId: { in: ids } },
    orderBy: { productId: "asc" },
  });
  const byId = new Map(stocks.map((item) => [item.productId, item]));
  const errors: string[] = [];
  for (const productId of ids) {
    const item = quantities.get(productId)!;
    const stock = byId.get(productId);
    if (!stock) {
      errors.push(`${item.name}: sem cadastro de estoque (solicitado ${asDecimal(item.quantity)}).`);
    } else if (direction === "DEBIT" && item.quantity.gt(stock.quantity)) {
      errors.push(`${item.name}: solicitado ${asDecimal(item.quantity)}; disponível ${asDecimal(stock.quantity)}.`);
    }
  }
  if (errors.length) {
    throw new SaleRuleError("Estoque insuficiente para confirmar o pedido: " + errors.join(" "));
  }
  for (const productId of ids) {
    const stock = byId.get(productId)!;
    const change = quantities.get(productId)!.quantity;
    const next = direction === "DEBIT" ? stock.quantity.sub(change) : stock.quantity.add(change);
    await tx.productStock.update({
      where: { id: stock.id },
      data: { quantity: next },
    });
    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: direction === "DEBIT" ? "SALE_STOCK_DEBIT" : "SALE_STOCK_RESTORE",
        entityType: "ProductStock",
        entityId: stock.id,
        metadata: {
          saleId, productId, kind: direction === "DEBIT" ? "SALE_DEBIT" : "SALE_RESTORE",
          before: {
            quantity: asDecimal(stock.quantity),
            minimum: asDecimal(stock.minimum), maximum: asDecimal(stock.maximum),
          },
          after: {
            quantity: asDecimal(next),
            minimum: asDecimal(stock.minimum), maximum: asDecimal(stock.maximum),
          },
          delta: asDecimal(direction === "DEBIT" ? change.neg() : change),
        },
      },
    });
  }
}
