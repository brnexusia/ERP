import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { deletePromotionDraft, updatePromotionDraft } from "@/modules/promotions/service";
import { promotionDraftUpdateSchema } from "@/modules/promotions/schema";
import { promotionErrorResponse } from "@/modules/promotions/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await context.params;
  try {
    return NextResponse.json({ draft: await deletePromotionDraft(session, id) });
  } catch (error) {
    const response = promotionErrorResponse(error);
    if (response) return response;
    throw error;
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const parsed = promotionDraftUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({
    error: "Dados da promoção inválidos.", details: parsed.error.flatten(),
  }, { status: 400 });
  const { id } = await context.params;
  try {
    return NextResponse.json({ draft: await updatePromotionDraft(session, id, parsed.data) });
  } catch (error) {
    const response = promotionErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
