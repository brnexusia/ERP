import { Prisma } from "@prisma/client";
import type { ClientAccessContext } from "@/modules/clients/service";

type SaleForReversal = {
  id: string; sellerMembershipId: string;
  payments: Array<{ id: string }>;
};

function sellerContribution(snapshot: Prisma.JsonValue, saleId: string): Prisma.Decimal {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return new Prisma.Decimal(0);
  const value = snapshot as Prisma.JsonObject;
  if (!Array.isArray(value.sales)) return new Prisma.Decimal(0);
  const line = value.sales.find((item) =>
    item && typeof item === "object" && !Array.isArray(item) &&
    (item as Prisma.JsonObject).saleId === saleId);
  if (!line || typeof line !== "object" || Array.isArray(line)) return new Prisma.Decimal(0);
  const amount = (line as Prisma.JsonObject).commission;
  return typeof amount === "string" ? new Prisma.Decimal(amount) : new Prisma.Decimal(0);
}

/**
 * Closed commission snapshots are never deleted. Pending payables are reduced,
 * while already-paid/reconciled amounts become a recorded clawback obligation
 * requiring manual financial recovery (no fake outgoing gateway transaction).
 */
export async function reverseClosedCommissions(
  tx: Prisma.TransactionClient,
  context: Pick<ClientAccessContext, "organizationId" | "userId">,
  sale: SaleForReversal, when: Date,
) {
  const closings = await tx.commissionClosing.findMany({
    where: {
      organizationId: context.organizationId,
      OR: [
        { kind: "SELLER", sourceId: sale.sellerMembershipId },
        { kind: "REPRESENTATIVE", sourceId: { in: sale.payments.map((p) => p.id) } },
      ],
    },
    include: { payable: { include: { reconciliations: { select: { id: true } } } } },
  });
  for (const closing of closings) {
    let amount = closing.kind === "SELLER"
      ? sellerContribution(closing.snapshot, sale.id)
      : closing.amount;
    if (amount.lte(0)) continue;
    // Never subtract more than remains. Closing can contain previous cancellations.
    amount = Prisma.Decimal.min(amount, closing.amount);
    const paid = closing.payable.status === "PAID" || closing.payable.reconciliations.length > 0;
    // Net recognized commission is reduced in both cases. Already-settled
    // payables remain immutable proof of cash previously paid.
    const next = closing.amount.sub(amount);
    await tx.commissionClosing.update({ where: { id: closing.id }, data: { amount: next } });
    if (!paid) {
      await tx.accountPayable.update({
        where: { id: closing.payableId },
        data: { amount: closing.payable.amount.sub(amount),
          ...(closing.payable.amount.lte(amount) ? { status: "CANCELED" as const } : {}) },
      });
    }
    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: paid ? "SALE_COMMISSION_CLAWBACK_DUE" : "SALE_COMMISSION_REVERSED",
        entityType: "CommissionClosing", entityId: closing.id,
        metadata: {
          saleId: sale.id, amount: amount.toFixed(2), payableId: closing.payableId,
          kind: closing.kind, requiresManualRecovery: paid,
          canceledAt: when.toISOString(),
        },
      },
    });
  }
}
