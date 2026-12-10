import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("operações reais: administrador cadastra vendedor, define meta e acessa vendas", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Uma jornada de escrita por tenant CI.");
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) throw Error("CI precisa do seed de administrador.");

  await login(page, adminEmail, adminPassword);
  await page.getByRole("link", { name: /Equipe & Acessos/ }).click();
  await expect(page.getByRole("heading", { name: "Equipe & Acessos" })).toBeVisible();
  await page.getByRole("button", { name: "+ Adicionar usuário" }).click();
  const userForm = page.locator("form.inventory-form");
  const stamp = Date.now();
  const name = "Vendedora Homologação " + stamp;
  const email = "pedro-e2e-" + stamp + "@example.test";
  const password = "pedro-seller-password-" + stamp;
  await userForm.locator('input[name="name"]').fill(name);
  await userForm.locator('input[name="email"]').fill(email);
  await userForm.locator('input[name="password"]').fill(password);
  await userForm.locator('select[name="role"]').selectOption("SELLER");
  await userForm.getByRole("button", { name: "Adicionar usuário" }).click();
  await expect(page.getByText("Acesso incluído nesta empresa; permissões definidas pelo perfil.")).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  await page.getByRole("link", { name: /Vendedores & Metas/ }).click();
  await expect(page.getByRole("heading", { name: "Vendedores & Metas" })).toBeVisible();
  const select = page.getByRole("combobox", { name: "Selecionar vendedor" });
  const selectedValue = await select.locator("option").filter({ hasText: name }).getAttribute("value");
  expect(selectedValue).toBeTruthy();
  await select.selectOption(selectedValue!);
  await expect(page.getByRole("heading", { name: "Objetivos e realização" })).toBeVisible();

  await page.getByRole("button", { name: "+ Definir meta" }).click();
  const goal = page.locator("form.inventory-form");
  await goal.locator('select[name="metric"]').selectOption("REVENUE");
  await goal.locator('input[name="targetValue"]').fill("1000");
  await goal.locator('input[name="startAt"]').fill("2026-12-01");
  await goal.locator('input[name="endAt"]').fill("2027-01-31");
  await goal.getByRole("button", { name: "Cadastrar meta" }).click();
  await expect(page.getByText("Meta criada com período explícito e histórico auditado.")).toBeVisible();

  await page.getByRole("link", { name: /Vendas & Pedidos/ }).click();
  await expect(page.getByRole("heading", { name: /Vendas/ }).first()).toBeVisible();

  const sellerContext = await browser.newContext({ baseURL: process.env.APP_URL ?? "http://127.0.0.1:3000" });
  try {
    const sellerPage = await sellerContext.newPage();
    await login(sellerPage, email, password);
    const forbidden = await sellerPage.request.get("/api/users");
    expect(forbidden.status()).toBe(403);
    const deniedPage = await sellerPage.goto("/users");
    expect(deniedPage?.status()).toBe(404);
  } finally { await sellerContext.close(); }
});
