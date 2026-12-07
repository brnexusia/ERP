import assert from "node:assert/strict";

const base = process.env.APP_URL ?? "http://127.0.0.1:3100";
const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD;
if (!email || !password) throw Error("Teste exige credenciais de administrador de CI, nunca produção.");
if (process.env.ERP_ENABLE_MODULE_3 !== "false" || process.env.ERP_ENABLE_MODULE_4 !== "false") {
  throw Error("O teste só pode rodar com ambos os módulos explicitamente desativados.");
}

async function check(path: string, expectedStatus: number, cookie?: string, init?: RequestInit) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    redirect: "manual",
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...init?.headers },
  });
  assert.equal(response.status, expectedStatus, `${init?.method ?? "GET"} ${path}: HTTP ${response.status}`);
  return response;
}

async function main() {
  const login = await check("/api/auth/login", 200, undefined, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie, "Login precisa emitir uma sessão de CI.");

  for (const path of ["/", "/clients", "/clients/settings", "/sales", "/reports", "/commissions", "/support", "/receivables", "/alerts"]) {
    await check(path, 200, cookie);
  }

  for (const [path, moduleNumber] of [
    ["/products", 3], ["/products/intelligence", 3], ["/catalog/any-token", 3],
    ["/finance", 4], ["/integrations", 4], ["/promotions", 4],
  ] as const) {
    const response = await check(path, 307, cookie);
    const destination = new URL(response.headers.get("location") ?? "", base);
    assert.equal(destination.pathname, "/locked", `Página ${path} deve redirecionar ao bloqueio.`);
    assert.equal(destination.searchParams.get("module"), String(moduleNumber));
    const denied = await check(`/locked?module=${moduleNumber}`, 200, cookie);
    assert.match(await denied.text(), new RegExp(`Módulo ${moduleNumber} bloqueado`));
  }

  for (const path of [
    "/api/products/produto-inexistente",
    "/api/products/produto-inexistente/stock/history",
    "/api/inventory/low-stock",
    "/api/reports/products/abc-distribution",
    "/api/catalog/any-token",
    "/api/promotions",
    "/api/finance/payables",
    "/api/finance/reports",
  ]) {
    const forbidden = await check(path, 403, cookie);
    assert.match((await forbidden.json()).error, /Módulo [34] bloqueado/);
  }

  await check("/api/products", 403, cookie, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  await check("/api/integrations", 403, cookie, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  const products = await (await check("/api/products", 200, cookie)).json();
  assert.ok(Array.isArray(products.products));
  for (const product of products.products) {
    assert.deepEqual(Object.keys(product).sort(), ["id", "name", "salePrice", "sku"].sort(),
      "Somente lookup comercial mínimo pode ser exposto com Módulo 3 fechado.");
  }

  const integrations = await (await check("/api/integrations", 200, cookie)).json();
  assert.ok(Array.isArray(integrations.integrations));
  assert.ok(integrations.integrations.every((row: { provider: string }) =>
    row.provider === "VAXCHAT" || row.provider === "VAXLAB"));

  const financial = await check("/api/finance/receivables", 200, cookie);
  assert.ok((await financial.json()).receivables !== undefined,
    "Cobranças do Módulo 2 precisam continuar acessíveis.");

  const dashboard = (await (await check("/api/dashboard", 200, cookie)).json()).dashboard;
  assert.equal(dashboard.inventory, null, "Dashboard não pode mostrar área do Módulo 3.");
  assert.equal(dashboard.finance, null, "Dashboard não pode mostrar área do Módulo 4.");
  const alerts = (await (await check("/api/alerts", 200, cookie)).json()).alerts;
  assert.equal(alerts.permissions.inventory, false);
  assert.deepEqual(alerts.lowStockProducts, []);

  console.log("✓ HTTP real: Módulos 1/2 liberados; 3/4 bloqueados em páginas e APIs");
  console.log("✓ Lookup de produtos, status Vax e cobranças preservados");
  console.log("✓ Dashboard e alertas sem dados dos módulos bloqueados");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
