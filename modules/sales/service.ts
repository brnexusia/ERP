import { reserveClientCredit, releaseClientCredit, redeemClientVale, refundClientVale } from "@/modules/sales/payment-ledger";
import { reverseClosedCommissions } from "@/modules/sales/commission-reversal";
import { moveSaleStock } from "@/modules/sales/stock-ledger";
import { applyPercentagePromotions } from "@/modules/promotions/pricing";
import { getSaleAmountLimitError, MAX_SALE_AMOUNT } from "@/modules/sales/amount-bounds";
import { PaymentStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertPermission, PermissionDeniedError } from "@/lib/auth/permissions";
import type { ClientAccessContext } from "@/modules/clients/service";
import type {
  ClientSellerAssignmentInput,
  SaleCreateInput,
  SalePaymentCreateInput,
  SalePaymentUpdateInput,
  SaleQuoteUpdateInput,
} from "@/modules/sales/schema";

export class SaleNotFoundError extends Error {
  constructor(message = "Venda não encontrada.") {
    super(message);
    this.name = "SaleNotFoundError";
  }
}

export class SaleRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaleRuleError";
  }
}

function saleInclude() {
  return {
    client: {
      include: {
        segment: true,
        responsibleSeller: { select: { id: true, userId: true, role: true, user: { select: { id: true, name: true } } } },
      },
    },
    seller: { select: { id: true, userId: true, role: true, user: { select: { id: true, name: true } } } },
    representative: true,
    items: {
      include: {
        product: {
          select: {
            id: true, name: true, sku: true,
            category: true, subcategory: true,
          },
        },
      },
      orderBy: { createdAt: "asc" as const },
    },
    payments: {
      include: { chequeReturn: { select: { id: true } } },
      orderBy: { createdAt: "asc" as const },
    },
  };
}

async function runSerializable<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      lastError = error;
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") {
        throw error;
      }
    }
  }
  throw lastError;
}

async function getSellerMembership(
  tx: Prisma.TransactionClient | typeof db,
  organizationId: string,
  membershipId: string,
) {
  const membership = await tx.membership.findFirst({
    where: {
      id: membershipId,
      organizationId,
      role: "SELLER",
      user: { status: "ACTIVE" },
    },
    include: { user: { select: { id: true, name: true, status: true } } },
  });
  if (!membership) {
    throw new SaleRuleError("Vendedora responsável inválida para esta empresa.");
  }
  return membership;
}

async function getClientForSale(
  tx: Prisma.TransactionClient | typeof db,
  organizationId: string,
  clientId: string,
) {
  const client = await tx.client.findFirst({
    where: { id: clientId, organizationId },
    include: { responsibleSeller: { select: { id: true, userId: true, role: true, user: { select: { id: true, name: true } } } } },
  });
  if (!client) throw new SaleNotFoundError("Cliente não encontrado.");
  return client;
}

async function resolveRepresentative(
  tx: Prisma.TransactionClient,
  context: ClientAccessContext,
  representativeId: string | null,
  requestedRate: string | undefined,
) {
  if (!representativeId) {
    if (requestedRate !== undefined) throw new SaleRuleError("Comissão exige um representante.");
    return { representativeId: null, representativeRate: null };
  }
  const rep = await tx.representative.findFirst({
    where: { id: representativeId, organizationId: context.organizationId },
  });
  if (!rep) throw new SaleRuleError("Representante não encontrado nesta empresa.");
  if (requestedRate !== undefined && !["OWNER", "ADMIN", "MANAGER"].includes(context.role)) {
    throw new PermissionDeniedError("organization:manage");
  }
  return {
    representativeId,
    representativeRate: requestedRate !== undefined
      ? new Prisma.Decimal(requestedRate)
      : rep.commissionPercent,
  };
}

async function buildItems(
  tx: Prisma.TransactionClient,
  organizationId: string,
  items: Array<{ productId: string; quantity: string }>,
) {
  const quantities = new Map<string, Prisma.Decimal>();
  for (const item of items) {
    const current = quantities.get(item.productId) ?? new Prisma.Decimal(0);
    quantities.set(item.productId, current.add(new Prisma.Decimal(item.quantity)));
  }

  const productIds = [...quantities.keys()];
  const products = await tx.product.findMany({
    where: { organizationId, id: { in: productIds } },
  });

  if (products.length !== productIds.length) {
    throw new SaleRuleError("Um ou mais produtos não pertencem à empresa ativa.");
  }

  const byId = new Map(products.map((product) => [product.id, product]));
  let grossAmount = new Prisma.Decimal(0);
  const rows = productIds.map((productId) => {
    const product = byId.get(productId)!;
    const quantity = quantities.get(productId)!;
    const validation = getSaleAmountLimitError(product.name, quantity, product.salePrice);
    if (validation) throw new SaleRuleError(validation);
    const lineTotal = product.salePrice.mul(quantity).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    grossAmount = grossAmount.add(lineTotal);
    if (grossAmount.gt(MAX_SALE_AMOUNT)) {
      throw new SaleRuleError("Total bruto do orçamento excede o limite monetário do banco (R$ 999.999.999.999,99). Reduza a quantidade ou o preço.");
    }
    return {
      organizationId,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity,
      unitPrice: product.salePrice,
      lineTotal,
    };
  });

  const now = new Date();
  const promotions = await tx.promotionDraft.findMany({
    where: {
      organizationId, active: true, kind: { in: ["PRODUCT", "CATEGORY"] },
      startsAt: { lte: now }, endsAt: { gte: now },
      OR: [
        { productId: { in: productIds } },
        { categoryId: { in: products.map((product) => product.categoryId) } },
      ],
    },
  });
  const applied = applyPercentagePromotions(rows.map((row) => ({
    productId: row.productId,
    categoryId: byId.get(row.productId)!.categoryId,
    lineTotal: row.lineTotal,
  })), promotions, now);
  return {
    rows, totalAmount: grossAmount.sub(applied.discountAmount),
    promotionDiscountAmount: applied.discountAmount,
    promotionDetails: applied.details,
  };
}

export async function listSellers(context: ClientAccessContext) {
  assertPermission(context.role, "sales:read");
  const sellers = await db.membership.findMany({
    where: {
      organizationId: context.organizationId,
      role: "SELLER",
      user: { status: "ACTIVE" },
    },
    include: { user: { select: { id: true, name: true, status: true } } },
    orderBy: { user: { name: "asc" } },
  });
  if (["OWNER", "ADMIN", "MANAGER", "FINANCE"].includes(context.role)) return sellers;
  return sellers.map(({ commissionPercent: _privateRate, ...publicSeller }) => publicSeller);
}

export async function assignResponsibleSeller(
  context: ClientAccessContext,
  clientId: string,
  input: ClientSellerAssignmentInput,
) {
  assertPermission(context.role, "clients:write");

  return db.$transaction(async (tx) => {
    const client = await getClientForSale(tx, context.organizationId, clientId);
    if (input.membershipId) {
      await getSellerMembership(tx, context.organizationId, input.membershipId);
    }

    const updated = await tx.client.update({
      where: { id: client.id },
      data: { responsibleSellerMembershipId: input.membershipId },
      include: {
        responsibleSeller: { select: { id: true, userId: true, role: true, user: { select: { id: true, name: true } } } },
      },
    });

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "CLIENT_RESPONSIBLE_SELLER_ASSIGN",
        entityType: "Client",
        entityId: client.id,
        metadata: { responsibleSellerMembershipId: input.membershipId },
      },
    });

    return updated;
  });
}

export async function listSales(context: ClientAccessContext) {
  assertPermission(context.role, "sales:read");
  return db.sale.findMany({
    where: { organizationId: context.organizationId },
    include: saleInclude(),
    orderBy: { createdAt: "desc" },
  });
}

export async function getSale(context: ClientAccessContext, saleId: string) {
  assertPermission(context.role, "sales:read");
  return db.sale.findFirst({
    where: { id: saleId, organizationId: context.organizationId },
    include: saleInclude(),
  });
}

export async function createQuote(context: ClientAccessContext, input: SaleCreateInput) {
  assertPermission(context.role, "sales:write");

  return db.$transaction(async (tx) => {
    const client = await getClientForSale(tx, context.organizationId, input.clientId);
    const sellerMembershipId = input.sellerMembershipId ?? client.responsibleSellerMembershipId;
    if (!sellerMembershipId) {
      throw new SaleRuleError("Defina a vendedora responsável antes de criar o orçamento.");
    }
    await getSellerMembership(tx, context.organizationId, sellerMembershipId);
    const { rows, totalAmount, promotionDiscountAmount, promotionDetails } =
      await buildItems(tx, context.organizationId, input.items);
    const representative = await resolveRepresentative(tx, context,
      input.representativeId === undefined ? client.representativeId : input.representativeId,
      input.representativeRate,
    );

    const sale = await tx.sale.create({
      data: {
        organizationId: context.organizationId,
        clientId: client.id,
        sellerMembershipId,
        representativeId: representative.representativeId,
        representativeRate: representative.representativeRate,
        channel: input.channel,
        totalAmount, promotionDiscountAmount, promotionDetails,
        items: { create: rows },
      },
      include: saleInclude(),
    });

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "SALE_QUOTE_CREATE",
        entityType: "Sale",
        entityId: sale.id,
        metadata: {
          clientId: sale.clientId,
          sellerMembershipId: sale.sellerMembershipId,
          representativeId: sale.representativeId,
          representativeRate: sale.representativeRate?.toFixed(2) ?? null,
          negotiatedRateByUserId: input.representativeRate === undefined ? null : context.userId,
          channel: sale.channel,
          totalAmount: sale.totalAmount.toFixed(2),
          promotionDiscountAmount: sale.promotionDiscountAmount.toFixed(2),
        },
      },
    });

    return sale;
  });
}

export async function updateQuote(
  context: ClientAccessContext,
  saleId: string,
  input: SaleQuoteUpdateInput,
) {
  assertPermission(context.role, "sales:write");

  return runSerializable(async (tx) => {
    const current = await tx.sale.findFirst({
      where: { id: saleId, organizationId: context.organizationId },
      include: { items: true, discountRequests: {
        where: { status: { in: ["PENDING", "APPROVED"] } },
        select: { id: true, status: true },
      } },
    });
    if (!current) throw new SaleNotFoundError();
    if (current.stage !== "QUOTE") {
      throw new SaleRuleError("Somente orçamentos podem ter itens, canal ou vendedora alterados.");
    }
    if (current.discountRequests.length > 0 || current.discountAmount.gt(0)) {
      throw new SaleRuleError("Desconto pendente ou aprovado: decida a solicitação antes de editar o orçamento. Orçamento com desconto aprovado não pode ser alterado.");
    }

    if (input.sellerMembershipId) {
      await getSellerMembership(tx, context.organizationId, input.sellerMembershipId);
    }

    const changedRepresentative = input.representativeId !== undefined;
    const representative = (changedRepresentative || input.representativeRate !== undefined)
      ? await resolveRepresentative(tx, context,
          changedRepresentative ? input.representativeId! : current.representativeId,
          input.representativeRate,
        )
      : null;

    let totalAmount = current.totalAmount;
    let promotionDiscountAmount = current.promotionDiscountAmount;
    let promotionDetails: Prisma.InputJsonValue | undefined;
    let itemUpdate: Prisma.SaleItemUpdateManyWithoutSaleNestedInput | undefined;
    if (input.items) {
      const built = await buildItems(tx, context.organizationId, input.items);
      totalAmount = built.totalAmount;
      promotionDiscountAmount = built.promotionDiscountAmount;
      promotionDetails = built.promotionDetails;
      itemUpdate = {
        deleteMany: {},
        create: built.rows,
      };
    }

    const sale = await tx.sale.update({
      where: { id: current.id },
      data: {
        sellerMembershipId: input.sellerMembershipId,
        representativeId: representative ? representative.representativeId : undefined,
        representativeRate: representative ? representative.representativeRate : undefined,
        channel: input.channel,
        totalAmount, promotionDiscountAmount, promotionDetails,
        items: itemUpdate,
      },
      include: saleInclude(),
    });

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "SALE_QUOTE_UPDATE",
        entityType: "Sale",
        entityId: sale.id,
        metadata: {
          totalAmount: sale.totalAmount.toFixed(2),
          representativeId: sale.representativeId,
          representativeRate: sale.representativeRate?.toFixed(2) ?? null,
          rateOverrideByUserId: input.representativeRate === undefined ? null : context.userId,
        },
      },
    });

    return sale;
  });
}

export async function confirmOrder(context: ClientAccessContext, saleId: string) {
  assertPermission(context.role, "sales:write");

  return runSerializable(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, organizationId: context.organizationId },
      include: { items: true, discountRequests: {
        where: { status: "PENDING" },
        select: { id: true },
      } },
    });
    if (!sale) throw new SaleNotFoundError();
    if (sale.stage !== "QUOTE") {
      throw new SaleRuleError("Apenas um orçamento pode evoluir para pedido.");
    }
    if (sale.discountRequests.length) {
      throw new SaleRuleError("O desconto solicitado precisa ser aprovado ou recusado antes de confirmar o pedido.");
    }
    if (sale.items.length === 0 || sale.totalAmount.lte(0)) {
      throw new SaleRuleError("O orçamento precisa ter produtos e valor antes de virar pedido.");
    }

    const seller = await getSellerMembership(tx, context.organizationId, sale.sellerMembershipId);
    // The quote never touches stock. Confirmation deducts physical quantity atomically.
    await moveSaleStock(tx, context, sale.id, sale.items, "DEBIT");
    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: {
        stage: "ORDER",
        orderedAt: new Date(),
        sellerCommissionRate: seller.commissionPercent,
      },
      include: saleInclude(),
    });

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "SALE_ORDER_CONFIRM",
        entityType: "Sale",
        entityId: sale.id,
        metadata: { sellerCommissionRate: seller.commissionPercent?.toFixed(2) ?? null },
      },
    });

    return updated;
  });
}

async function refreshSalePaymentStage(tx: Prisma.TransactionClient, saleId: string) {
  const sale = await tx.sale.findUnique({
    where: { id: saleId },
    include: { payments: true },
  });
  if (!sale) throw new SaleNotFoundError();

  const settled = sale.payments
    .filter((payment) => payment.status === PaymentStatus.PAID)
    .reduce((total, payment) => total.add(payment.amount), new Prisma.Decimal(0));

  if (settled.gte(sale.totalAmount) && sale.stage === "ORDER") {
    return tx.sale.update({
      where: { id: sale.id },
      data: { stage: "PAID", paidAt: new Date() },
      include: saleInclude(),
    });
  }

  return tx.sale.findUniqueOrThrow({ where: { id: sale.id }, include: saleInclude() });
}

export async function addSalePayment(
  context: ClientAccessContext,
  saleId: string,
  input: SalePaymentCreateInput,
  source: "SALES" | "FINANCE" = "SALES",
) {
  if (source === "FINANCE") assertPermission(context.role, "finance:write");
  else assertPermission(context.role, "sales:write");

  return runSerializable(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, organizationId: context.organizationId },
      include: { payments: true },
    });
    if (!sale) throw new SaleNotFoundError();
    if (input.idempotencyKey) {
      const previous = await tx.salePayment.findFirst({
        where: { organizationId: context.organizationId, saleId, idempotencyKey: input.idempotencyKey },
      });
      if (previous) {
        if (previous.method !== input.method || !previous.amount.eq(input.amount)) {
          throw new SaleRuleError("Chave de idempotência reutilizada com dados diferentes.");
        }
        return { payment: previous, sale: await tx.sale.findUniqueOrThrow({
          where: { id: sale.id }, include: saleInclude(),
        }) };
      }
    }
    if (sale.stage !== "ORDER") {
      throw new SaleRuleError("Pagamentos só podem ser registrados em pedidos ainda não quitados.");
    }

    const amount = new Prisma.Decimal(input.amount);
    const registeredAmount = sale.payments.reduce(
      (total, payment) => total.add(payment.amount),
      new Prisma.Decimal(0),
    );
    if (registeredAmount.add(amount).gt(sale.totalAmount)) {
      throw new SaleRuleError("A soma dos pagamentos não pode ultrapassar o valor do pedido.");
    }

    const payment = await tx.salePayment.create({
      data: {
        organizationId: context.organizationId,
        saleId: sale.id,
        idempotencyKey: input.idempotencyKey ?? null,
        method: input.method,
        status: input.status,
        amount,
        dueDate: input.dueDate ?? null,
        chequeBank: input.chequeBank ?? null,
        chequeNumber: input.chequeNumber ?? null,
        chequeHolder: input.chequeHolder ?? null,
        chequeDepositAt: input.chequeDepositAt ?? null,
        settledAt: input.status === "PAID" ? new Date() : null,
      },
    });

    // Apply financial movements inside the same serializable transaction as the payment.
    if (input.status === "PENDING") {
      await reserveClientCredit(
        tx, context, sale.clientId, payment.id, sale.id, payment.method, payment.amount,
      );
    } else if (payment.method === "VALE") {
      await redeemClientVale(tx, context, sale.clientId, payment.id, sale.id, payment.amount);
    }

    const updatedSale = await refreshSalePaymentStage(tx, sale.id);

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "SALE_PAYMENT_CREATE",
        entityType: "SalePayment",
        entityId: payment.id,
        metadata: {
          saleId: sale.id,
          method: payment.method,
          status: payment.status,
          amount: payment.amount.toFixed(2),
          chequeNumber: payment.chequeNumber,
        },
      },
    });

    return { payment, sale: updatedSale };
  });
}

export async function updateSalePayment(
  context: ClientAccessContext,
  saleId: string,
  paymentId: string,
  input: SalePaymentUpdateInput,
) {
  assertPermission(context.role, "sales:write");

  return runSerializable(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, organizationId: context.organizationId },
    });
    if (!sale) throw new SaleNotFoundError();
    if (sale.stage !== "ORDER") {
      throw new SaleRuleError("Pagamentos de uma venda já quitada não podem ser revertidos.");
    }

    const current = await tx.salePayment.findFirst({
      where: { id: paymentId, saleId: sale.id, organizationId: context.organizationId },
    });
    if (!current) throw new SaleNotFoundError("Pagamento não encontrado.");
    if (current.status === "PAID" && input.status !== "PAID") {
      throw new SaleRuleError("Um pagamento quitado não pode voltar para pendente.");
    }

    // A settled payment cannot be debited twice. Legacy pending receivables
    // without a reserve are settled without touching the credit ledger.
    if (current.status === "PENDING" && input.status === "PAID") {
      if (current.method === "VALE") {
        await redeemClientVale(tx, context, sale.clientId, current.id, sale.id, current.amount);
      } else {
        await releaseClientCredit(
          tx, context, sale.clientId, current.id, sale.id, current.method, current.amount,
        );
      }
    }

    const payment = await tx.salePayment.update({
      where: { id: current.id },
      data: {
        status: input.status,
        settledAt: input.status === "PAID" ? current.settledAt ?? new Date() : null,
      },
    });
    const updatedSale = await refreshSalePaymentStage(tx, sale.id);

    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId,
        userId: context.userId,
        action: "SALE_PAYMENT_UPDATE",
        entityType: "SalePayment",
        entityId: payment.id,
        metadata: { saleId: sale.id, status: payment.status },
      },
    });

    return { payment, sale: updatedSale };
  });
}

/**
 * ADMIN/OWNER authorization for paid orders is evaluated before mutating anything.
 * The order, inventory, credit/vale movements, payment statuses, and commission
 * reversals commit atomically. Cancellation is non-repeatable.
 */
export async function cancelOrder(
  context: ClientAccessContext,
  saleId: string,
  reason: string,
) {
  assertPermission(context.role, "sales:write");
  return runSerializable(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, organizationId: context.organizationId },
      include: { items: true, payments: true },
    });
    if (!sale) throw new SaleNotFoundError();
    if (sale.stage === "CANCELED") {
      throw new SaleRuleError("Este pedido já foi cancelado. Nenhum estorno foi repetido.");
    }
    if (sale.stage === "QUOTE") {
      throw new SaleRuleError("Esta operação cancela pedidos confirmados, não orçamentos.");
    }
    if (sale.payments.some((payment) => payment.status === "PAID") &&
        !["OWNER", "ADMIN"].includes(context.role)) {
      throw new PermissionDeniedError("organization:manage");
    }

    await moveSaleStock(tx, context, sale.id, sale.items, "RESTORE");
    const canceledAt = new Date();
    for (const payment of sale.payments) {
      if (payment.status === "PENDING") {
        await releaseClientCredit(
          tx, context, sale.clientId, payment.id, sale.id, payment.method, payment.amount,
        );
        await tx.salePayment.update({ where: { id: payment.id }, data: { status: "CANCELED" } });
      } else if (payment.status === "PAID") {
        if (payment.method === "VALE") {
          await refundClientVale(tx, context, sale.clientId, payment.id, sale.id, payment.amount);
        }
        await tx.salePayment.update({
          where: { id: payment.id }, data: { status: "REFUNDED", refundedAt: canceledAt },
        });
      }
    }

    // Previews exclude CANCELED orders by stage. Closed/paid commissions are
    // preserved as historical records, with explicit reversal or clawback logs.
    await reverseClosedCommissions(tx, context, sale, canceledAt);

    const canceled = await tx.sale.update({
      where: { id: sale.id },
      data: {
        stage: "CANCELED",
        canceledAt, canceledByUserId: context.userId,
        cancellationReason: reason,
      },
      include: saleInclude(),
    });
    await tx.auditLog.create({
      data: {
        organizationId: context.organizationId, userId: context.userId,
        action: "SALE_ORDER_CANCEL", entityType: "Sale", entityId: sale.id,
        metadata: {
          beforeStage: sale.stage, reason, canceledAt: canceledAt.toISOString(),
          restoredStock: sale.items.map((item) => ({
            productId: item.productId, quantity: item.quantity.toFixed(3),
          })),
          paymentIds: sale.payments.map((payment) => payment.id),
        },
      },
    });
    return canceled;
  });
}

export async function getClientPurchaseHistory(context: ClientAccessContext, clientId: string) {
  assertPermission(context.role, "sales:read");
  await getClientForSale(db, context.organizationId, clientId);

  return db.sale.findMany({
    where: {
      organizationId: context.organizationId,
      clientId,
      stage: "PAID",
    },
    include: saleInclude(),
    orderBy: { paidAt: "desc" },
  });
}
