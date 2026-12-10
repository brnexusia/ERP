import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Residual ordered amount is an obligation even before payment installments exist. */
export async function listUnallocatedSaleBalances(organizationId: string) {
  const orders = await db.sale.findMany({
    where: { organizationId, stage: "ORDER" },
    include: {
      payments: { select: { amount: true, status: true } },
      client: true,
      seller: { select: {
        id: true, userId: true, role: true,
        user: { select: { id: true, name: true } },
      } },
    },
    orderBy: { orderedAt: "asc" },
  });
  return orders.map(({ payments, ...sale }) => ({
    sale,
    amount: sale.totalAmount.sub(payments
      .filter((payment) => payment.status === "PENDING" || payment.status === "PAID")
      .reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0))),
  })).filter((entry) => entry.amount.gt(0));
}
