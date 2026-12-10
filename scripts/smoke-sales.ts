import assert from "node:assert/strict";
import { db } from "../lib/db";
import { decideSaleDiscount } from "../modules/sales/discounts";

const BASE_URL = process.env.APP_URL ?? "http://127.0.0.1:3000";

function cookiePair(setCookie: string | null): string {
  if (!setCookie) throw new Error("Login não retornou cookie de sessão.");
  return setCookie.split(";", 1)[0];
}

async function requestJson(
  path: string,
  cookie: string,
  options: { method?: string; body?: unknown } = {},
) {
  return fetch(`${BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Cookie: cookie,
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: "manual",
  });
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const slug = process.env.SEED_ORG_SLUG ?? "pedro-ci";
  if (!adminEmail || !password) throw new Error("Credenciais seed são obrigatórias.");

  const organization = await db.organization.findUnique({ where: { slug } });
  const admin = await db.user.findUnique({ where: { email: adminEmail } });
  assert.ok(organization && admin, "Seed base não encontrado.");

  const sellerEmail = `seller-sales-${Date.now()}@example.test`;
  const seller = await db.user.create({
    data: { name: "Vendedora Smoke", email: sellerEmail },
  });
  const sellerMembership = await db.membership.create({
    data: {
      organizationId: organization.id,
      userId: seller.id,
      role: "SELLER",
    },
  });

  const login = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password }),
    redirect: "manual",
  });
  assert.equal(login.status, 200);
  const cookie = cookiePair(login.headers.get("set-cookie"));

  // Verify the sales workspace is exposed only to authenticated tenant users.
  const salesPage = await requestJson("/sales", cookie);
  assert.equal(salesPage.status, 200, "Sales & Orders page must be available after login.");
  assert.match(await salesPage.text(), /Vendas &amp; Pedidos|Vendas & Pedidos/);
  const blockedPage = await fetch(`${BASE_URL}/sales`, { redirect: "manual" });
  assert.ok([302, 303, 307, 308].includes(blockedPage.status),
    "Sales workspace must redirect an anonymous visitor.");

  let clientId: string | null = null;
  let representativeId: string | null = null;
  let secondSaleId: string | null = null;
  let discountSaleId: string | null = null;
  let thirdSaleId: string | null = null;
  let categoryId: string | null = null;
  let productId: string | null = null;
  let saleId: string | null = null;
  let secondOrganizationId: string | null = null;

  try {
    const representativeResponse = await requestJson("/api/representatives", cookie, {
      method: "POST",
      body: { name: "Representante Comercial Smoke", commissionPercent: "5.00" },
    });
    assert.equal(representativeResponse.status, 201);
    representativeId = (await representativeResponse.json()).representative.id;

    const sellersResponse = await requestJson("/api/sellers", cookie);
    assert.equal(sellersResponse.status, 200);
    const sellers = (await sellersResponse.json()).sellers;
    assert.ok(sellers.some((item: { id: string }) => item.id === sellerMembership.id));

    const clientResponse = await requestJson("/api/clients", cookie, {
      method: "POST",
      body: {
        name: "Cliente Comercial Smoke",
        document: "529.982.247-25",
        whatsapp: "55 71 96666-2222",
        email: "cliente-comercial@example.test",
        representativeId,
        address: {
          postalCode: "44470-000",
          street: "Rua Comercial",
          number: "10",
          district: "Centro",
          city: "Vera Cruz",
          state: "BA",
          country: "BR"
        }
      }
    });
    assert.equal(clientResponse.status, 201, `Cliente falhou: ${clientResponse.status}`);
    clientId = (await clientResponse.json()).client.id;

    const assignResponse = await requestJson(`/api/clients/${clientId}/responsible-seller`, cookie, {
      method: "PATCH",
      body: { membershipId: sellerMembership.id }
    });
    assert.equal(assignResponse.status, 200);
    assert.equal((await assignResponse.json()).client.responsibleSeller.id, sellerMembership.id);

    const categoryResponse = await requestJson("/api/product-categories", cookie, {
      method: "POST",
      body: { name: "Categoria Comercial Smoke" }
    });
    assert.equal(categoryResponse.status, 201);
    categoryId = (await categoryResponse.json()).category.id;

    const productResponse = await requestJson("/api/products", cookie, {
      method: "POST",
      body: {
        name: "Produto Comercial Smoke",
        sku: "SALE-SMOKE-001",
        categoryId,
        brandManufacturer: "Marca Smoke",
        description: "Produto para validar o fluxo comercial central.",
        costPrice: "10.00",
        salePrice: "29.90",
        unitMeasure: "UN",
        stock: { quantity: "50", minimum: "5", maximum: "100" }
      }
    });
    assert.equal(productResponse.status, 201);
    productId = (await productResponse.json()).product.id;
    // DECIMAL(14,2) accepts a very large unit price, but quantity × price
    // must be rejected with a clear business error, never an HTTP 500.
    await db.product.update({
      where: { id: productId! },
      data: { salePrice: "999999999999.99" },
    });
    const overflowQuote = await requestJson("/api/sales", cookie, {
      method: "POST",
      body: { clientId, channel: "WHATSAPP", items: [{ productId, quantity: "2" }] },
    });
    assert.equal(overflowQuote.status, 422, "Preço × quantidade acima da precisão deve retornar 422.");
    assert.match((await overflowQuote.json()).error, /Produto Comercial Smoke.*quantidade.*preço.*limite/);
    const invalidQuantity = await requestJson("/api/sales", cookie, {
      method: "POST",
      body: { clientId, channel: "WHATSAPP", items: [{ productId, quantity: "999999999999.001" }] },
    });
    assert.equal(invalidQuantity.status, 400, "Quantidade que não cabe no banco deve retornar 400.");
    await db.product.update({ where: { id: productId! }, data: { salePrice: "29.90" } });


    const quoteResponse = await requestJson("/api/sales", cookie, {
      method: "POST",
      body: {
        clientId,
        channel: "WHATSAPP",
        items: [{ productId, quantity: "2" }]
      }
    });
    assert.equal(quoteResponse.status, 201, `Orçamento falhou: ${quoteResponse.status}`);
    const quote = (await quoteResponse.json()).sale;
    assert.ok(!JSON.stringify(quote).includes("passwordHash"), "Venda não pode incluir hash de senha da vendedora.");
    saleId = quote.id;
    assert.equal(quote.stage, "QUOTE");
    assert.equal(Object.hasOwn(quote.seller, "commissionPercent"), false,
      "O vínculo público da vendedora na venda não deve expor a taxa de comissão.");
    assert.equal(Object.hasOwn(quote.client.responsibleSeller, "commissionPercent"), false,
      "Dados aninhados do cliente na venda não devem expor a taxa da vendedora.");
    assert.equal(quote.representativeId, representativeId);
    assert.equal(String(quote.representativeRate), "5");
    assert.equal(quote.sellerMembershipId, sellerMembership.id);
    assert.equal(String(quote.totalAmount), "59.8");
    assert.equal(quote.items.length, 1);

    const updateQuoteResponse = await requestJson(`/api/sales/${saleId}`, cookie, {
      method: "PATCH",
      body: { items: [{ productId, quantity: "3" }], channel: "SITE", representativeRate: "4.50" }
    });
    assert.equal(updateQuoteResponse.status, 200);
    const updatedQuote = (await updateQuoteResponse.json()).sale;
    assert.equal(updatedQuote.id, saleId);
    assert.equal(updatedQuote.stage, "QUOTE");
    assert.equal(String(updatedQuote.representativeRate), "4.5");
    assert.equal(updatedQuote.channel, "SITE");
    assert.equal(String(updatedQuote.totalAmount), "89.7");
    const initialStock = await db.productStock.findFirstOrThrow({ where: { productId: productId! } });
    assert.equal(initialStock.quantity.toFixed(3), "50.000", "Orçamento não altera estoque.");
    const oversellQuote = await requestJson(`/api/sales/${saleId}`, cookie, {
      method: "PATCH", body: { items: [{ productId, quantity: "51" }] },
    });
    assert.equal(oversellQuote.status, 200, "Orçamento pode estimar mais que estoque.");
    const oversellOrder = await requestJson(`/api/sales/${saleId}/order`, cookie, { method: "POST" });
    assert.equal(oversellOrder.status, 422);
    const oversellMessage = (await oversellOrder.json()).error as string;
    assert.match(oversellMessage, /Produto Comercial Smoke.*solicitado 51\.000.*disponível 50\.000/);
    const unchangedStock = await db.productStock.findFirstOrThrow({ where: { productId: productId! } });
    assert.equal(unchangedStock.quantity.toFixed(3), "50.000");
    const restoredQuote = await requestJson(`/api/sales/${saleId}`, cookie, {
      method: "PATCH", body: { items: [{ productId, quantity: "3" }] },
    });
    assert.equal(restoredQuote.status, 200);

    const orderResponse = await requestJson(`/api/sales/${saleId}/order`, cookie, { method: "POST" });
    assert.equal(orderResponse.status, 200);
    const order = (await orderResponse.json()).sale;
    assert.equal(order.id, saleId);
    assert.equal(order.stage, "ORDER");
    assert.ok(order.orderedAt);
    assert.equal((await db.productStock.findFirstOrThrow({ where: { productId: productId! } })).quantity.toFixed(3),
      "47.000", "Confirmação deve debitar 3 unidades.");
    assert.equal(await db.auditLog.count({ where: {
      organizationId: organization.id, action: "SALE_STOCK_DEBIT", entityType: "ProductStock",
      metadata: { path: ["saleId"], equals: saleId! },
    } }), 1, "Baixa deve criar exatamente um evento.");

    const mutateOrderResponse = await requestJson(`/api/sales/${saleId}`, cookie, {
      method: "PATCH",
      body: { channel: "PHYSICAL_STORE" }
    });
    assert.equal(mutateOrderResponse.status, 422, "Pedido não deve voltar a ser orçamento editável.");

    const invalidPixDueDate = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: {
        method: "PIX",
        status: "PAID",
        amount: "1.00",
        dueDate: "2026-10-15T15:00:00.000Z"
      }
    });
    assert.equal(
      invalidPixDueDate.status,
      400,
      "Pix não deve aceitar vencimento; à vista/pré-datado pertence a boleto/cheque no escopo oficial.",
    );

    // Every new instalment needs manager approval and an available credit limit.
    const unauthorizedCredit = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: { method: "BOLETO", status: "PENDING", amount: "30.00",
        dueDate: "2026-10-15T15:00:00.000Z" },
    });
    assert.equal(unauthorizedCredit.status, 422, "Compra a prazo exige autorização do gestor.");
    const authorizeCredit = await requestJson(`/api/clients/${clientId}/credit-policy`, cookie, {
      method: "PATCH",
      body: { creditAllowed: true, creditMethods: ["BOLETO", "CHEQUE"] },
    });
    assert.equal(authorizeCredit.status, 200);
    const insufficientCreditLimit = await requestJson(`/api/clients/${clientId}/credit`, cookie, {
      method: "PATCH", body: { creditLimit: "20.00" },
    });
    assert.equal(insufficientCreditLimit.status, 200);
    const exceededCredit = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: { method: "BOLETO", status: "PENDING", amount: "30.00",
        dueDate: "2026-10-15T15:00:00.000Z" },
    });
    assert.equal(exceededCredit.status, 422, "Limite insuficiente deve impedir a venda a prazo.");
    const creditLimit = await requestJson(`/api/clients/${clientId}/credit`, cookie, {
      method: "PATCH", body: { creditLimit: "50.00" },
    });
    assert.equal(creditLimit.status, 200);

    const pendingPaymentResponse = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: {
        method: "BOLETO",
        status: "PENDING",
        amount: "30.00",
        dueDate: "2026-10-15T15:00:00.000Z"
      }
    });
    assert.equal(pendingPaymentResponse.status, 201);
    const pendingResult = (await pendingPaymentResponse.json()).result;
    const pendingPaymentId = pendingResult.payment.id as string;
    assert.equal(pendingResult.sale.stage, "ORDER");
    assert.equal(pendingResult.payment.settledAt, null);
    assert.ok(pendingResult.payment.dueDate, "Boleto pré-datado deve preservar vencimento.");
    const creditReserved = await db.clientCreditAccount.findFirstOrThrow({
      where: { clientId: clientId!, organizationId: organization.id },
    });
    assert.equal(creditReserved.usedAmount.toFixed(2), "30.00",
      "Parcela a prazo deve reservar exatamente seu valor.");


    const paidPaymentResponse = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: {
        method: "PIX",
        status: "PAID",
        idempotencyKey: "3d21a604-928f-47fb-9aaa-b23388fd0131",
        amount: "59.70"
      }
    });
    assert.equal(paidPaymentResponse.status, 201);
    const partialResult = (await paidPaymentResponse.json()).result;
    assert.equal(partialResult.sale.stage, "ORDER");
    assert.equal(partialResult.payment.dueDate, null, "Pix à vista não deve possuir vencimento.");
    const replay = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: { method: "PIX", status: "PAID", amount: "59.70",
        idempotencyKey: "3d21a604-928f-47fb-9aaa-b23388fd0131" },
    });
    assert.equal(replay.status, 201, "Reenvio idêntico deve retornar o mesmo recebimento.");
    assert.equal((await replay.json()).result.payment.id, partialResult.payment.id,
      "Idempotência não pode criar um pagamento duplicado.");
    assert.equal(await db.salePayment.count({ where: { saleId: saleId!, organizationId: organization.id } }), 2);

    const overpaymentResponse = await requestJson(`/api/sales/${saleId}/payments`, cookie, {
      method: "POST",
      body: { method: "PIX", status: "PAID", amount: "0.01" }
    });
    assert.equal(overpaymentResponse.status, 422, "Pagamento acima do total registrado deve ser bloqueado.");

    const settleResponse = await requestJson(
      `/api/sales/${saleId}/payments/${pendingPaymentId}`,
      cookie,
      { method: "PATCH", body: { status: "PAID" } },
    );
    assert.equal(settleResponse.status, 200);
    const settled = (await settleResponse.json()).result;
    assert.equal(settled.sale.id, saleId);
    assert.equal(settled.sale.stage, "PAID");
    assert.ok(settled.sale.paidAt);
    const creditReleased = await db.clientCreditAccount.findFirstOrThrow({
      where: { clientId: clientId!, organizationId: organization.id },
    });
    assert.equal(creditReleased.usedAmount.toFixed(2), "0.00",
      "Quitar boleto reservado deve liberar o limite.");


    const purchaseHistoryResponse = await requestJson(`/api/clients/${clientId}/purchases`, cookie);
    assert.equal(purchaseHistoryResponse.status, 200);
    const purchases = (await purchaseHistoryResponse.json()).purchases;
    assert.equal(purchases.length, 1);
    assert.equal(purchases[0].id, saleId);
    assert.equal(purchases[0].stage, "PAID");
    assert.equal(purchases[0].payments.length, 2);

    const extraQuote = await requestJson("/api/sales", cookie, {
      method: "POST",
      body: { clientId, channel: "PHYSICAL_STORE", items: [{ productId, quantity: "1" }] },
    });
    assert.equal(extraQuote.status, 201);
    secondSaleId = (await extraQuote.json()).sale.id;
    const extraOrder = await requestJson(`/api/sales/${secondSaleId}/order`, cookie, { method: "POST" });
    assert.equal(extraOrder.status, 200);
    const valePayment = await requestJson(`/api/sales/${secondSaleId}/payments`, cookie, {
      method: "POST",
      body: { method: "VALE", amount: "20.00", status: "PENDING", dueDate: "2026-12-15T12:00:00.000Z" },
    });
    assert.equal(valePayment.status, 201);
    const valePaymentId = (await valePayment.json()).result.payment.id as string;
    const cashPayment = await requestJson(`/api/sales/${secondSaleId}/payments`, cookie, {
      method: "POST",
      body: { method: "CASH", amount: "9.90", status: "PAID" },
    });
    assert.equal(cashPayment.status, 201);
    const cashBody = (await cashPayment.json()).result;
    assert.equal(cashBody.sale.stage, "ORDER");
    const valeWithoutFunds = await requestJson(`/api/sales/${secondSaleId}/payments/${valePaymentId}`, cookie, {
      method: "PATCH", body: { status: "PAID" },
    });
    assert.equal(valeWithoutFunds.status, 422, "Vale sem saldo não pode quitar pedido.");
    const addValeFunds = await requestJson(`/api/clients/${clientId}/vale/movements`, cookie, {
      method: "POST", body: { amountDelta: "25.00", note: "Crédito para teste de resgate" },
    });
    assert.equal(addValeFunds.status, 201);
    const settleVale = await requestJson(`/api/sales/${secondSaleId}/payments/${valePaymentId}`, cookie, {
      method: "PATCH", body: { status: "PAID" },
    });
    assert.equal(settleVale.status, 200);
    assert.equal((await settleVale.json()).result.sale.stage, "PAID");
    const valeAccount = await db.clientValeAccount.findFirstOrThrow({
      where: { clientId: clientId!, organizationId: organization.id },
    });
    assert.equal(valeAccount.balance.toFixed(2), "5.00");
    const valeDebitCount = await db.clientValeMovement.count({
      where: { clientId: clientId!, organizationId: organization.id, amountDelta: "-20" },
    });
    assert.equal(valeDebitCount, 1, "Resgate de vale deve gerar apenas uma baixa.");
    const duplicateValeSettlement = await requestJson(
      `/api/sales/${secondSaleId}/payments/${valePaymentId}`, cookie,
      { method: "PATCH", body: { status: "PAID" } },
    );
    assert.equal(duplicateValeSettlement.status, 422, "Pedido quitado não deve ser debitado novamente.");
    const stableValeAccount = await db.clientValeAccount.findFirstOrThrow({
      where: { clientId: clientId!, organizationId: organization.id },
    });
    assert.equal(stableValeAccount.balance.toFixed(2), "5.00");
    const cashFlowResponse = await requestJson("/api/finance/cash-flow", cookie);
    assert.equal(cashFlowResponse.status, 200);
    const cashFlow = (await cashFlowResponse.json()).cashFlow;
    assert.equal(
      cashFlow.entries.some((entry: { sourceId: string }) => entry.sourceId === valePaymentId),
      false,
      "Vale pré-pago não representa uma nova entrada bancária.",
    );

    console.log("✓ representante por venda, percentual negociado e pagamentos cash/vale validados");

    // Safe discounted-order flow. No mutable prices until management approval.
    const discountQuoteResponse = await requestJson("/api/sales", cookie, {
      method: "POST",
      body: { clientId, channel: "WHATSAPP", items: [{ productId, quantity: "1" }] },
    });
    assert.equal(discountQuoteResponse.status, 201);
    const discountQuote = (await discountQuoteResponse.json()).sale;
    discountSaleId = discountQuote.id;
    assert.equal(Number(discountQuote.totalAmount).toFixed(2), "29.90");
    assert.equal(Number(discountQuote.discountAmount), 0);

    const invalidDiscount = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie, {
      method: "POST", body: { percent: "100", reason: "Desconto total não permitido" },
    });
    assert.equal(invalidDiscount.status, 400, "Desconto 100% não pode ser solicitado.");

    const requestedResponse = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie, {
      method: "POST", body: { percent: "10", reason: "Campanha de negociação autorizável" },
    });
    assert.equal(requestedResponse.status, 201, "Solicitação de desconto deve ser criada.");
    const firstRequest = (await requestedResponse.json()).discount;
    assert.equal(firstRequest.status, "PENDING");
    assert.equal(Number(firstRequest.discountAmount).toFixed(2), "2.99");

    const duplicateRequest = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie, {
      method: "POST", body: { percent: "11", reason: "Tentativa duplicada" },
    });
    assert.equal(duplicateRequest.status, 422);
    const blockedOrder = await requestJson(`/api/sales/${discountSaleId}/order`, cookie, { method: "POST" });
    assert.equal(blockedOrder.status, 422, "Pedido não deve avançar com desconto pendente.");
    const blockedEdit = await requestJson(`/api/sales/${discountSaleId}`, cookie, {
      method: "PATCH", body: { channel: "SITE" },
    });
    assert.equal(blockedEdit.status, 422, "Orçamento não pode ser editado com desconto pendente.");

    const sellerCannotApprove = await decideSaleDiscount(
      { organizationId: organization.id, userId: seller.id, role: "SELLER" },
      discountSaleId!, firstRequest.id, { decision: "APPROVE" },
    ).then(() => false, () => true);
    assert.equal(sellerCannotApprove, true, "Vendedora não pode aprovar descontos.");

    const rejectResponse = await requestJson(
      `/api/sales/${discountSaleId}/discounts/${firstRequest.id}/decision`, cookie,
      { method: "POST", body: { decision: "REJECT", reason: "Aguardando nova proposta" } },
    );
    assert.equal(rejectResponse.status, 200);
    const afterReject = await db.sale.findUniqueOrThrow({ where: { id: discountSaleId! } });
    assert.equal(afterReject.totalAmount.toFixed(2), "29.90");
    assert.equal(afterReject.discountAmount.toFixed(2), "0.00");

    const allowedEdit = await requestJson(`/api/sales/${discountSaleId}`, cookie, {
      method: "PATCH", body: { channel: "SITE" },
    });
    assert.equal(allowedEdit.status, 200, "Rejeição deve liberar edição.");
    const secondRequestResponse = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie, {
      method: "POST", body: { percent: "10", reason: "Condição final da negociação" },
    });
    assert.equal(secondRequestResponse.status, 201);
    const secondRequest = (await secondRequestResponse.json()).discount;

    const approveResponse = await requestJson(
      `/api/sales/${discountSaleId}/discounts/${secondRequest.id}/decision`, cookie,
      { method: "POST", body: { decision: "APPROVE" } },
    );
    assert.equal(approveResponse.status, 200);
    const approvedRequest = (await approveResponse.json()).discount;
    assert.equal(approvedRequest.status, "APPROVED");

    const doubleApproval = await requestJson(
      `/api/sales/${discountSaleId}/discounts/${secondRequest.id}/decision`, cookie,
      { method: "POST", body: { decision: "APPROVE" } },
    );
    assert.equal(doubleApproval.status, 422, "Aprovação duplicada não pode cobrar desconto duas vezes.");
    const pricedQuote = await db.sale.findUniqueOrThrow({
      where: { id: discountSaleId! },
      include: { items: true },
    });
    assert.equal(pricedQuote.discountAmount.toFixed(2), "2.99");
    assert.equal(pricedQuote.totalAmount.toFixed(2), "26.91");
    assert.equal(pricedQuote.items[0].lineTotal.toFixed(2), "29.90",
      "O preço bruto dos produtos deve ser preservado.");

    const afterApprovalEdit = await requestJson(`/api/sales/${discountSaleId}`, cookie, {
      method: "PATCH", body: { items: [{ productId, quantity: "2" }] },
    });
    assert.equal(afterApprovalEdit.status, 422, "Aprovação deve congelar o orçamento.");
    const discountedOrder = await requestJson(`/api/sales/${discountSaleId}/order`, cookie, {
      method: "POST",
    });
    assert.equal(discountedOrder.status, 200);
    assert.equal((await discountedOrder.json()).sale.totalAmount, "26.91");
    const paymentForNet = await requestJson(`/api/sales/${discountSaleId}/payments`, cookie, {
      method: "POST", body: { method: "CASH", status: "PAID", amount: "26.91" },
    });
    assert.equal(paymentForNet.status, 201);
    assert.equal((await paymentForNet.json()).result.sale.stage, "PAID");
    const afterPaymentDiscount = await db.sale.findUniqueOrThrow({ where: { id: discountSaleId! } });
    assert.equal(afterPaymentDiscount.totalAmount.toFixed(2), "26.91");
    const readDiscount = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie);
    assert.equal(readDiscount.status, 200);
    assert.equal((await readDiscount.json()).requests.length, 2);
    const auditApprovals = await db.auditLog.count({
      where: { organizationId: organization.id, action: "SALE_DISCOUNT_APPROVE",
        entityType: "SaleDiscountRequest", entityId: secondRequest.id },
    });
    assert.equal(auditApprovals, 1, "Aprovação deve ter trilha única de auditoria.");
    console.log("✓ descontos auditados: requisição, rejeição, aprovação, bloqueio, pagamento líquido e duplicação");

    // Full residual receivable is visible even when no installment has been registered.
    const thirdQuote = await requestJson("/api/sales", cookie, {
      method: "POST", body: { clientId, channel: "SITE", items: [{ productId, quantity: "1" }] },
    });
    assert.equal(thirdQuote.status, 201);
    thirdSaleId = (await thirdQuote.json()).sale.id;
    assert.equal((await db.productStock.findFirstOrThrow({ where: { productId: productId! } })).quantity.toFixed(3), "45.000");
    assert.equal((await requestJson(`/api/sales/${thirdSaleId}/order`, cookie, { method: "POST" })).status, 200);
    const debtBefore = await requestJson("/api/finance/receivables", cookie);
    assert.equal(debtBefore.status, 200);
    const balanceBefore = (await debtBefore.json()).receivables.find(
      (row: { saleId: string; unallocated?: boolean }) => row.saleId === thirdSaleId && row.unallocated);
    assert.equal(Number(balanceBefore.amount).toFixed(2), "29.90");

    const installment = await requestJson(`/api/finance/receivables/${thirdSaleId}/installments`, cookie, {
      method: "POST", body: { method: "BOLETO", status: "PENDING", amount: "10.00",
        dueDate: "2027-01-15T15:00:00.000Z",
        idempotencyKey: "dfe0c021-53cf-4cb0-95e6-d7e4ae44d25d" },
    });
    assert.equal(installment.status, 201, "Financeiro deve gerar parcela do saldo integral.");
    const debtAfter = await requestJson("/api/finance/receivables", cookie);
    const balanceAfter = (await debtAfter.json()).receivables.find(
      (row: { saleId: string; unallocated?: boolean }) => row.saleId === thirdSaleId && row.unallocated);
    assert.equal(Number(balanceAfter.amount).toFixed(2), "19.90");

    const stockBeforeCancel = (await db.productStock.findFirstOrThrow({ where: { productId: productId! } })).quantity;
    const canceledPending = await requestJson(`/api/sales/${thirdSaleId}/cancel`, cookie, {
      method: "POST", body: { reason: "Cliente desistiu do pedido" },
    });
    assert.equal(canceledPending.status, 200);
    assert.equal((await canceledPending.json()).sale.stage, "CANCELED");
    const pendingAfter = await db.salePayment.findFirstOrThrow({ where: { saleId: thirdSaleId! } });
    assert.equal(pendingAfter.status, "CANCELED");
    assert.equal((await db.productStock.findFirstOrThrow({ where: { productId: productId! } })).quantity.toFixed(3),
      stockBeforeCancel.add(1).toFixed(3));
    const reservedCreditAfterCancel = await db.clientCreditAccount.findFirstOrThrow({ where: { clientId: clientId! } });
    assert.equal(reservedCreditAfterCancel.usedAmount.toFixed(2), "0.00");
    const doubleCancel = await requestJson(`/api/sales/${thirdSaleId}/cancel`, cookie, {
      method: "POST", body: { reason: "Tentativa de cancelamento duplicado" },
    });
    assert.equal(doubleCancel.status, 422);

    const unprivilegedCancel = await import("../modules/sales/service").then(({ cancelOrder }) =>
      cancelOrder({ organizationId: organization.id, userId: seller.id, role: "SELLER" },
        secondSaleId!, "Cancelamento não autorizado")).then(() => false, () => true);
    assert.equal(unprivilegedCancel, true, "Vendedora não pode cancelar pedido quitado.");
    const paidCancel = await requestJson(`/api/sales/${secondSaleId}/cancel`, cookie, {
      method: "POST", body: { reason: "Devolução integral do pedido quitado" },
    });
    assert.equal(paidCancel.status, 200);
    assert.equal((await paidCancel.json()).sale.stage, "CANCELED");
    assert.equal((await db.salePayment.count({ where: { saleId: secondSaleId!, status: "REFUNDED" } })), 2);
    assert.equal((await db.clientValeAccount.findFirstOrThrow({ where: { clientId: clientId! } })).balance.toFixed(2),
      "25.00", "Vale utilizado deve ser reposto exatamente uma vez.");
    const cashAfter = await requestJson("/api/finance/cash-flow", cookie);
    assert.equal(cashAfter.status, 200);
    assert.ok((await cashAfter.json()).cashFlow.entries.some(
      (entry: { source: string }) => entry.source === "SALE_REFUND"), "Fluxo de caixa deve registrar a saída de estorno.");

    const saleCount = await db.sale.count({ where: { id: saleId!, organizationId: organization.id } });
    assert.equal(saleCount, 1, "Orçamento, pedido e pagamento devem permanecer no mesmo registro de venda.");

    const secondOrganization = await db.organization.create({
      data: { name: "Sales CI Second", slug: `sales-ci-second-${Date.now()}` }
    });
    secondOrganizationId = secondOrganization.id;
    await db.membership.create({
      data: { organizationId: secondOrganization.id, userId: admin.id, role: "ADMIN" }
    });

    const switchResponse = await requestJson("/api/auth/organization", cookie, {
      method: "POST",
      body: { organizationId: secondOrganization.id }
    });
    assert.equal(switchResponse.status, 200);

    const crossTenantResponse = await requestJson(`/api/sales/${saleId}`, cookie);
    assert.equal(crossTenantResponse.status, 404, "Venda de outra empresa deveria retornar 404.");
    const crossTenantDiscounts = await requestJson(`/api/sales/${discountSaleId}/discounts`, cookie);
    assert.equal(crossTenantDiscounts.status, 404,
      "Descontos de outra organização não podem ser consultados.");

    console.log("✓ vínculo cliente-vendedora validado");
    console.log("✓ orçamento -> pedido -> pagamento no mesmo registro validado");
    console.log("✓ itens, quantidade, canal, valores e vendedora preservados");
    console.log("✓ boleto pré-datado, Pix à vista e quitação final validados");
    console.log("✓ vencimento indevido em Pix bloqueado pela API");
    console.log("✓ histórico de compras real do cliente validado");
    console.log("✓ isolamento multiempresa do fluxo comercial validado");
  } finally {
    await db.session.deleteMany({ where: { userId: admin.id } });
    if (secondOrganizationId) {
      await db.organization.deleteMany({ where: { id: secondOrganizationId } });
    }
    if (saleId || secondSaleId || discountSaleId || thirdSaleId) {
      await db.sale.deleteMany({
        where: { id: { in: [saleId, secondSaleId, discountSaleId, thirdSaleId].filter((id): id is string => id !== null) } },
      });
    }
    if (productId) await db.product.deleteMany({ where: { id: productId, organizationId: organization.id } });
    if (categoryId) await db.productCategory.deleteMany({ where: { id: categoryId, organizationId: organization.id } });
    if (clientId) await db.client.deleteMany({ where: { id: clientId, organizationId: organization.id } });
    if (representativeId) await db.representative.deleteMany({ where: { id: representativeId, organizationId: organization.id } });
    await db.membership.deleteMany({ where: { id: sellerMembership.id } });
    await db.user.deleteMany({ where: { id: seller.id } });
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
