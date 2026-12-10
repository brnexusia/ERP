import assert from "node:assert/strict";
import { lookupRegistration } from "../modules/clients/registration-lookup";

const mocked = (fn: (url: string) => Response) =>
  (async (input: RequestInfo | URL) => fn(String(input))) as typeof fetch;

async function main() {
  const cep = "40100000";
  const cnpj = "11222333000181";
  const fallback = await lookupRegistration("cep", cep, mocked((url) =>
    url.includes("viacep.com.br") ? new Response(null, { status: 429 }) :
      Response.json({ cep: "40100-000", city: "Salvador", state: "BA", street: "Rua Teste" })));
  assert.equal(fallback.status, 200);
  assert.equal((fallback.body as { source: string }).source, "BrasilAPI");
  const cnpjWs = await lookupRegistration("cnpj", cnpj, mocked((url) =>
    url.includes("brasilapi.com.br") ? new Response(null, { status: 503 }) :
      Response.json({ razao_social: "Empresa Teste Ltda", estabelecimento: {
        cnpj, nome_fantasia: "Teste", cep, logradouro: "Principal", tipo_logradouro: "Rua",
        numero: "20", bairro: "Centro", cidade: { nome: "Salvador" }, estado: { sigla: "BA" },
      } })));
  assert.equal(cnpjWs.status, 200);
  assert.equal((cnpjWs.body as { source: string }).source, "CNPJ.ws");
  const missing = await lookupRegistration("cep", cep, mocked(() => new Response(null, { status: 404 })));
  assert.equal(missing.status, 404);
  const blocked = await lookupRegistration("cnpj", cnpj, mocked(() => new Response(null, { status: 429 })));
  assert.equal(blocked.status, 503);
  const invalid = await lookupRegistration("cep", "401x0000", mocked(() => { throw Error("Upstream not allowed"); }));
  assert.equal(invalid.status, 400);
  console.log("Lookup: fallback BrasilAPI/CNPJ.ws, 404, 429, validação — OK");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
