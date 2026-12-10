import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { apiValidationMessage } from "../lib/ui/api-validation-message";
import { saoPauloDayISO } from "../lib/dates/sao-paulo-day";
import { getSaleAmountLimitError } from "../modules/sales/amount-bounds";

const D = (value: string) => new Prisma.Decimal(value);

assert.equal(saoPauloDayISO("2026-12-10"), "2026-12-10T03:00:00.000Z");
assert.equal(saoPauloDayISO("2026-12-10", true), "2026-12-11T02:59:59.999Z");
assert.equal(saoPauloDayISO("2028-02-29", true), "2028-03-01T02:59:59.999Z");
assert.throws(() => saoPauloDayISO("2026-02-30", true), /Dia inexistente/);
assert.throws(() => saoPauloDayISO("2026-12-10T18:00", true), /Data inválida/);

const fieldError = apiValidationMessage({
  error: "Dados inválidos.",
  details: { fieldErrors: {
    representativeId: ["Não encontrado."], items: ["Quantidade inválida."],
  }, formErrors: [] },
}, "Erro genérico.");
assert.match(fieldError, /representante: Não encontrado/);
assert.match(fieldError, /produtos e quantidades: Quantidade inválida/);
assert.match(apiValidationMessage({ error: "Representante inválido.", field: "representativeId" }, "Erro"),
  /Campo: representante/);
assert.equal(apiValidationMessage(null, "Falha"), "Falha");

assert.equal(getSaleAmountLimitError("Teste", D("1"), D("999999999999.99")), null);
assert.match(getSaleAmountLimitError("Teste", D("2"), D("999999999999.99"))!, /quantidade × preço/);
assert.match(getSaleAmountLimitError("Teste", D("99999999999.999"), D("1")) ?? "", /^$/);
assert.match(getSaleAmountLimitError("Teste", D("100000000000"), D("1"))!, /quantidade acumulada/);
console.log("Bloco 3: dia final São Paulo, campos inválidos e precisão monetária — OK");
