import { test, expect, type Page } from "@playwright/test";

async function login(page: Page) {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw Error("Teste exige credenciais do tenant CI.");
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("CNPJ indisponível permite preenchimento manual e consulta posterior preserva dados", async ({ page }) => {
  await login(page);
  await page.goto("/clients");
  await page.getByRole("button", { name: /Novo cliente/ }).click();
  const form = page.locator("form.client-form");
  await expect(form).toBeVisible();
  await page.route("**/api/clients/lookup?**", (route) => route.fulfill({
    status: 503, contentType: "application/json",
    body: JSON.stringify({ error: "Serviços indisponíveis. Preencha manualmente." }),
  }));
  await form.locator('input[name="document"]').fill("11222333000181");
  await form.getByRole("button", { name: "Buscar CNPJ" }).click();
  await expect(form.getByText("Serviços indisponíveis. Preencha manualmente.")).toBeVisible();
  await form.locator('input[name="name"]').fill("Cadastro manual preservado");
  await page.unroute("**/api/clients/lookup?**");
  await page.route("**/api/clients/lookup?**", (route) => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ business: {
      name: "Empresa Consultada", email: "consulta@example.invalid",
      address: { postalCode: "40100000", street: "Rua Teste", number: "15",
        district: "Centro", city: "Salvador", state: "BA" },
    } }),
  }));
  page.once("dialog", (dialog) => dialog.dismiss());
  await form.getByRole("button", { name: "Buscar CNPJ" }).click();
  await expect(form.getByText(/Consulta concluída/)).toBeVisible();
  await expect(form.locator('input[name="name"]')).toHaveValue("Cadastro manual preservado");
  await expect(form.locator('input[name="city"]')).toHaveValue("Salvador");
});

test("primeiro produto: categoria inline e característica em texto livre", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Evitar escrita duplicada no tenant CI.");
  await login(page);
  await page.goto("/products");
  await page.getByRole("button", { name: "+ Novo produto" }).click();
  await page.getByRole("button", { name: "+ Nova categoria" }).click();
  await page.getByRole("textbox", { name: "Nome da nova categoria" })
    .fill("Categoria Primeira Operação " + Date.now());
  await page.getByRole("button", { name: "Cadastrar e selecionar" }).click();
  await expect(page.getByRole("button", { name: "+ Nova categoria" })).toBeVisible();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Salvar produto" }) });
  await form.getByRole("textbox", { name: /Nome \*/ }).fill("Produto da primeira operação");
  await form.getByRole("textbox", { name: /SKU \*/ }).fill("PEDRO-FIRST-" + Date.now());
  await form.getByRole("textbox", { name: /Descrição \*/ }).fill("Produto de homologação de usabilidade.");
  await form.getByRole("textbox", { name: /Características/ }).fill("Folheado, textura natural.");
  await form.getByRole("textbox", { name: /Preço de custo/ }).fill("10.00");
  await form.getByRole("textbox", { name: /Preço de venda/ }).fill("29.90");
  await form.getByRole("button", { name: "Salvar produto" }).click();
  await expect(page.getByText(/Produto cadastrado/)).toBeVisible();
});

test("representante: criação e atualização pelo formulário", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Escrita única no tenant CI.");
  await login(page);
  await page.goto("/clients/settings");
  const section = page.locator("section.erp-panel").filter({ has: page.getByRole("heading", { name: "Representantes" }) });
  const form = section.locator("form").first();
  const unique = "Representante de teste " + Date.now();
  await form.locator('input[name="name"]').fill(unique);
  await form.locator('input[name="commissionPercent"]').fill("3.5");
  await form.getByRole("button", { name: "Adicionar representante" }).click();
  await expect(section.getByText(unique)).toBeVisible();
  await section.getByRole("button", { name: "Editar representante " + unique }).click();
  const editForm = section.getByRole("form", { name: "Editar representante " + unique });
  await editForm.locator('input[name="name"]').fill(unique + " editado");
  await editForm.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(section.getByText(unique + " editado")).toBeVisible();
});
