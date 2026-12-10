type ApiErrorData = {
  error?: unknown;
  field?: unknown;
  details?: {
    fieldErrors?: Record<string, unknown>;
    formErrors?: unknown;
  };
};

const labels: Record<string, string> = {
  name: "nome", document: "CPF/CNPJ", whatsapp: "WhatsApp",
  email: "e-mail", address: "endereço", street: "rua",
  postalCode: "CEP", quantity: "quantidade", items: "produtos e quantidades",
  representativeId: "representante", sellerMembershipId: "vendedora",
  productId: "produto", clientId: "cliente", salePrice: "preço de venda",
  costPrice: "preço de custo", amount: "valor", dueDate: "vencimento",
  startsAt: "início da vigência", endsAt: "fim da vigência",
  active: "ativação", discountPercent: "percentual de desconto",
};

/** The API may return Zod.flatten(); surface the actual invalid input field. */
export function apiValidationMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const data = payload as ApiErrorData;
  const message = typeof data.error === "string" && data.error.trim() ? data.error : fallback;
  const issues: string[] = [];
  if (data.details?.fieldErrors && typeof data.details.fieldErrors === "object") {
    for (const [field, descriptions] of Object.entries(data.details.fieldErrors)) {
      if (!Array.isArray(descriptions)) continue;
      const text = descriptions.filter((entry): entry is string => typeof entry === "string");
      if (text.length) issues.push(`${labels[field] ?? field}: ${text.join("; ")}`);
    }
  }
  if (Array.isArray(data.details?.formErrors)) {
    issues.push(...data.details.formErrors.filter((entry): entry is string => typeof entry === "string"));
  }
  if (!issues.length && typeof data.field === "string") {
    issues.push(`Campo: ${labels[data.field] ?? data.field}`);
  }
  return issues.length ? `${message} (${issues.join(" | ")})` : message;
}
