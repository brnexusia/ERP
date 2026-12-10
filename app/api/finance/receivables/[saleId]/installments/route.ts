import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { salePaymentCreateSchema } from "@/modules/sales/schema";
import { addSalePayment } from "@/modules/sales/service";
import { saleErrorResponse } from "@/modules/sales/http";
import { redactCommercialRates } from "@/modules/sales/response-privacy";

type RouteContext = { params: Promise<{ saleId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const payload = salePaymentCreateSchema.safeParse(await request.json().catch(() => null));
  if (!payload.success) return NextResponse.json({
    error: "Dados da parcela inválidos.", details: payload.error.flatten(),
  }, { status: 400 });
  const { saleId } = await context.params;
  try {
    return NextResponse.json(redactCommercialRates(session.role, {
      result: await addSalePayment(session, saleId, payload.data, "FINANCE"),
    }), { status: 201 });
  } catch (error) {
    const mapped = saleErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}
