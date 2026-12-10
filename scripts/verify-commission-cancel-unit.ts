import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { reverseClosedCommissions } from "../modules/sales/commission-reversal";

const D = (value: string) => new Prisma.Decimal(value);

async function main() {
  const pending = {
    id: "closing1", organizationId: "tenant", kind: "SELLER", sourceId: "seller1",
    payableId: "payable1", amount: D("12.00"),
    snapshot: { sales: [
      { saleId: "sale1", commission: "5.00" },
      { saleId: "sale2", commission: "7.00" },
    ] },
    payable: { amount: D("12.00"), status: "PENDING", reconciliations: [] },
  };
  const paid = {
    id: "closing2", organizationId: "tenant", kind: "REPRESENTATIVE", sourceId: "payment1",
    payableId: "payable2", amount: D("2.00"),
    snapshot: { calculation: "INSTALLMENT_DUE_DATE", saleId: "sale1" },
    payable: { amount: D("2.00"), status: "PAID", reconciliations: [] },
  };
  const logs: Array<{ data: { action: string; metadata: { amount: string } } }> = [];
  const closingUpdates: Array<{ where: { id: string }; data: { amount: Prisma.Decimal } }> = [];
  const payableUpdates: Array<{ where: { id: string }; data: { amount: Prisma.Decimal; status?: string } }> = [];
  const tx = {
    commissionClosing: {
      findMany: async () => [pending, paid],
      update: async (args: { where: { id: string }; data: { amount: Prisma.Decimal } }) => {
        closingUpdates.push(args);
      },
    },
    accountPayable: {
      update: async (args: { where: { id: string }; data: { amount: Prisma.Decimal; status?: string } }) => {
        payableUpdates.push(args);
      },
    },
    auditLog: { create: async (args: { data: { action: string; metadata: { amount: string } } }) => {
      logs.push(args);
    } },
  } as unknown as Prisma.TransactionClient;
  await reverseClosedCommissions(tx, { organizationId: "tenant", userId: "admin" },
    { id: "sale1", sellerMembershipId: "seller1", payments: [{ id: "payment1" }] }, new Date());
  assert.equal(closingUpdates.length, 2);
  assert.equal(closingUpdates[0].data.amount.toFixed(2), "7.00");
  assert.equal(closingUpdates[1].data.amount.toFixed(2), "0.00");
  assert.equal(payableUpdates.length, 1);
  assert.equal(payableUpdates[0].data.amount.toFixed(2), "7.00");
  assert.equal(logs[0].data.action, "SALE_COMMISSION_REVERSED");
  assert.equal(logs[1].data.action, "SALE_COMMISSION_CLAWBACK_DUE");
  assert.equal(logs[1].data.metadata.amount, "2.00");
  console.log("Comissão: fechamento pendente reduzido e valor já pago sinalizado para recuperação.");
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
