import { expect, test, type Page } from "@playwright/test";

const paths = [
  ["/", "dashboard"], ["/clients", "clients"], ["/clients/settings", "client-settings"],
  ["/sales", "sales"], ["/sellers", "sellers"], ["/products", "products"],
  ["/products/intelligence", "product-intelligence"], ["/alerts", "alerts"],
  ["/reports", "reports"], ["/commissions", "commissions"], ["/receivables", "receivables"],
  ["/support", "support"], ["/finance", "finance"], ["/integrations", "integrations"],
  ["/promotions", "promotions"], ["/users", "users"],
] as const;

async function login(page: Page) {
  const email = process.env.SEED_ADMIN_EMAIL, password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw Error("Bloco 4 deve usar exclusivamente credenciais CI.");
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
}

async function assertUsable(page: Page, route: string) {
  const result = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const main = document.querySelector<HTMLElement>("main.erp-main");
    const clipped: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>(
      "main button, main input, main select, main textarea, main a.primary-button, main a.secondary-button",
    )) {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" ||
        !element.getClientRects().length) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      let parent = element.parentElement;
      let localScroll = false;
      while (parent && parent !== main) {
        const css = getComputedStyle(parent);
        if (/(auto|scroll)/.test(css.overflowX) && parent.scrollWidth > parent.clientWidth + 3) {
          localScroll = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (!localScroll && (rect.left < -5 || rect.right > viewport + 5)) {
        clipped.push(`${element.tagName}: ${(element.textContent ?? element.getAttribute("name") ?? "")
          .trim().slice(0, 45)} [${Math.round(rect.left)}, ${Math.round(rect.right)}]`);
      }
    }
    const tables = [...document.querySelectorAll<HTMLElement>(
      ".client-table-wrap, .inventory-table-wrap",
    )].map((el) => ({
      clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
      inViewport: el.getBoundingClientRect().right <= viewport + 4,
    }));
    return {
      viewport,
      scrollWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      mainWidth: main?.getBoundingClientRect().width ?? 0,
      clipped,
      tables,
      mainTop: main?.getBoundingClientRect().top ?? 0,
    };
  });
  expect(result.mainWidth, route + ": conteúdo deve ter largura útil").toBeGreaterThan(0);
  expect(result.scrollWidth, route + ": página não pode transbordar").toBeLessThanOrEqual(result.viewport + 3);
  expect(result.bodyWidth, route + ": body não pode transbordar").toBeLessThanOrEqual(result.viewport + 3);
  expect(result.clipped, route + ": ações não podem ficar fora da tela").toEqual([]);
  expect(result.tables.every((table) => table.inViewport),
    route + ": apenas tabela interna pode rolar lateralmente").toBe(true);
  return result;
}

test("todas as 16 telas acessíveis cabem em desktop e celular, sem botões cortados", async ({ page }, info) => {
  test.setTimeout(240_000);
  const isMobile = info.project.name.startsWith("mobile");
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await login(page);
  for (const [path, name] of paths) {
    const response = await page.goto(path);
    expect(response?.status(), `${path} responde 200`).toBe(200);
    await expect(page.locator("main h1").first(), `${path} possui título visível`).toBeVisible();
    const result = await assertUsable(page, path);
    if (isMobile) {
      expect(result.mainTop, `${path}: menu móvel compacto não deve consumir a tela`)
        .toBeLessThanOrEqual(180);
      await expect(page.getByRole("button", { name: "Abrir menu de navegação" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Navegação principal" })).toBeHidden();
    } else {
      await expect(page.getByRole("navigation", { name: "Navegação principal" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Abrir menu de navegação" })).toBeHidden();
    }
    await page.screenshot({
      path: `test-results/${info.project.name}-block4-${name}.png`, fullPage: true,
    });
  }
  expect(pageErrors, "Nenhuma tela pode gerar exceção JS no navegador").toEqual([]);
});

test("menu móvel abre e fecha, navega e permanece acessível pelo teclado", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-chromium", "Comportamento exclusivo do celular.");
  await login(page);
  const toggle = page.getByRole("button", { name: "Abrir menu de navegação" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav).toBeVisible();
  await expect(page.getByRole("button", { name: "Fechar menu de navegação" }))
    .toHaveAttribute("aria-expanded", "true");
  const rects = await nav.evaluate((element) => ({
    top: element.getBoundingClientRect().top,
    bottom: element.getBoundingClientRect().bottom,
    viewport: window.innerHeight,
  }));
  expect(rects.bottom).toBeLessThanOrEqual(rects.viewport + 4);
  await page.getByRole("button", { name: "Fechar menu de navegação" }).click();
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Abrir menu de navegação" }).click();
  await nav.getByRole("link", { name: /Relatórios & BI/ }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole("heading", { name: "Relatórios & BI" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegação principal" })).toBeHidden();
});

test("formulários principais continuam acessíveis e inteiros quando abertos", async ({ page }, info) => {
  test.setTimeout(120_000);
  await login(page);
  const cases = [
    ["/clients", /Novo cliente/, "form.client-form"],
    ["/sales", /Novo orçamento/, ".sales-quote-form"],
    ["/products", /Novo produto/, "form"],
    ["/support", /Registrar atendimento/, "form"],
    ["/users", /Adicionar usuário/, "form.inventory-form"],
    ["/receivables", /Nova cobrança/, "form.manual-debt-form"],
  ] as const;
  for (const [path, label, selector] of cases) {
    await page.goto(path);
    await page.getByRole("button", { name: label }).first().click();
    await expect(page.locator(selector).first(), `Formulário de ${path} deve aparecer`).toBeVisible();
    await assertUsable(page, path + " (formulário aberto)");
    await page.screenshot({
      path: `test-results/${info.project.name}-block4-form-${path.slice(1)}.png`,
      fullPage: true,
    });
  }
});

test("checkbox de promoção mantém tamanho e alinhamento de controle, não de campo de texto", async ({ page }) => {
  await login(page);
  await page.goto("/promotions");
  const checkbox = page.getByRole("checkbox", { name: "Ativa dentro da vigência" });
  await expect(checkbox).toBeVisible();
  await expect(checkbox).toBeChecked();
  const geometry = await checkbox.evaluate((input) => {
    const box = input.getBoundingClientRect();
    const label = input.closest("label")?.getBoundingClientRect();
    return { width: box.width, height: box.height, center: (box.top + box.bottom) / 2,
      labelCenter: label ? (label.top + label.bottom) / 2 : -999 };
  });
  expect(geometry.width, "Checkbox não pode herdar 100% da largura do formulário").toBeLessThanOrEqual(22);
  expect(geometry.height, "Checkbox não pode herdar altura de input de texto").toBeLessThanOrEqual(22);
  expect(Math.abs(geometry.center - geometry.labelCenter), "Checkbox e texto devem compartilhar a mesma linha")
    .toBeLessThanOrEqual(6);
  await checkbox.uncheck();
  await expect(checkbox).not.toBeChecked();
  await checkbox.check();
  await expect(checkbox).toBeChecked();
});
