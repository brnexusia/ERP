import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { PermissionDeniedError } from "@/lib/auth/permissions";
import { representativeCreateSchema, updateRepresentative } from "@/modules/clients/commercial-settings";

type RouteContext = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const parsed = representativeCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Revise nome, WhatsApp e comissão (0 a 100%).", details: parsed.error.flatten() }, { status: 400 });
  }
  try {
    const { id } = await context.params;
    const representative = await updateRepresentative(session, id, parsed.data);
    return representative ? NextResponse.json({ representative })
      : NextResponse.json({ error: "Representante não encontrado nesta empresa." }, { status: 404 });
  } catch (error) {
    if (error instanceof PermissionDeniedError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
}
