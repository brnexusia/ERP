import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { assertPermission, PermissionDeniedError } from "@/lib/auth/permissions";

import { isValidCnpj } from "@/modules/clients/document";
import { lookupRegistration } from "@/modules/clients/registration-lookup";

export async function GET(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  try { assertPermission(session.role, "clients:read"); }
  catch (error) {
    if (error instanceof PermissionDeniedError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  const value = (url.searchParams.get("value") ?? "").replace(/\D/g, "");
  if (type !== "cep" && type !== "cnpj") return NextResponse.json({error:"Tipo de consulta inválido."},{status:400});
  if (type === "cep" ? value.length !== 8 : !isValidCnpj(value)) {
    return NextResponse.json({error:type==="cep"?"Informe um CEP válido de 8 dígitos.":"CNPJ inválido. Confira os 14 dígitos e tente novamente."},{status:400});
  }
  const result = await lookupRegistration(type,value);
  return NextResponse.json(result.body,{status:result.status,headers:{"Cache-Control":"private, no-store"}});
}
