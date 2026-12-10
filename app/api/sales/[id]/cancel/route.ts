import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { redactCommercialRates } from "@/modules/sales/response-privacy";
import { saleErrorResponse } from "@/modules/sales/http";
import { cancelOrder } from "@/modules/sales/service";
import { z } from "zod";

type RouteContext = { params: Promise<{ id: string }> };
const schema = z.object({ reason: z.string().trim().min(5).max(500) });

export async function POST(request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({
    error: "Informe o motivo do cancelamento (mínimo 5 caracteres).",
    details: parsed.error.flatten(),
  }, { status: 400 });
  const { id } = await context.params;
  try {
    return NextResponse.json(redactCommercialRates(session.role, {
      sale: await cancelOrder(session, id, parsed.data.reason),
    }));
  } catch (error) {
    const response = saleErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
