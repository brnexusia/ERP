import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { listProductStockHistory } from "@/modules/products/service";
import { productErrorResponse } from "@/modules/products/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await context.params;
  try {
    return NextResponse.json(
      { history: await listProductStockHistory(session, id) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const response = productErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
