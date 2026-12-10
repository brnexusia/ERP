import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { moveSaleStock } from "../modules/sales/stock-ledger";

async function main() {
  const rows = [{ id: "stock-p1", productId: "p1", quantity: new Prisma.Decimal("4.000"),
    minimum: new Prisma.Decimal(0), maximum: new Prisma.Decimal(100) }];
  const movements: unknown[] = [];
  const tx = {
    productStock: {
      findMany: async () => rows,
      update: async ({ data }: { data: { quantity: Prisma.Decimal } }) => {
        rows[0].quantity = data.quantity;
      },
    },
    auditLog: { create: async (entry: unknown) => { movements.push(entry); } },
  } as unknown as Prisma.TransactionClient;
  const context = { organizationId: "org1", userId: "user1" };
  await moveSaleStock(tx, context, "sale1",
    [{ productId: "p1", productName: "Peça teste", quantity: new Prisma.Decimal(3) }], "DEBIT");
  assert.equal(rows[0].quantity.toFixed(3), "1.000");
  assert.equal(movements.length, 1);
  assert.equal((movements[0] as { data: { action: string } }).data.action, "SALE_STOCK_DEBIT");
  await assert.rejects(
    moveSaleStock(tx, context, "sale2",
      [{ productId: "p1", productName: "Peça teste", quantity: new Prisma.Decimal(2) }], "DEBIT"),
    /Peça teste.*solicitado 2\.000.*disponível 1\.000/,
  );
  assert.equal(rows[0].quantity.toFixed(3), "1.000");
  assert.equal(movements.length, 1);
  await moveSaleStock(tx, context, "sale1",
    [{ productId: "p1", productName: "Peça teste", quantity: new Prisma.Decimal(3) }], "RESTORE");
  assert.equal(rows[0].quantity.toFixed(3), "4.000");
  assert.equal((movements[1] as { data: { action: string } }).data.action, "SALE_STOCK_RESTORE");
  console.log("Estoque: confirmação, insuficiência e devolução auditadas");
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
