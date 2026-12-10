import { z } from "zod";

const date = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const percentage = z.union([z.string(), z.number()])
  .transform((value) => String(value).trim().replace(",", "."))
  .refine((value) => /^\d{1,2}(?:\.\d{1,2})?$/.test(value) && Number(value) > 0 &&
    Number(value) < 100, "Percentual precisa ser maior que zero e menor que 100.");

const common = {
  name: z.string().trim().min(1).max(160),
  notes: z.string().trim().max(2000).nullable().optional(),
};
const pricing = {
  discountPercent: percentage.optional(),
  startsAt: date.optional(),
  endsAt: date.optional(),
  active: z.boolean().optional().default(false),
};
const product = z.object({
  ...common, ...pricing, kind: z.literal("PRODUCT"), productId: z.string().cuid(),
}).strict();
const category = z.object({
  ...common, ...pricing, kind: z.literal("CATEGORY"), categoryId: z.string().cuid(),
}).strict();
// Historical progressive drafts are preserved but never active or calculable.
const byAmount = z.object({
  ...common, kind: z.literal("PROGRESSIVE_VALUE"),
}).strict();
const byQuantity = z.object({
  ...common, kind: z.literal("PROGRESSIVE_QUANTITY"),
}).strict();

export const promotionDraftCreateSchema = z.discriminatedUnion("kind", [
  product, category, byAmount, byQuantity,
]).superRefine((value, context) => {
  if (value.kind !== "PRODUCT" && value.kind !== "CATEGORY") return;
  if (value.startsAt && value.endsAt && value.startsAt > value.endsAt) {
    context.addIssue({ code: "custom", path: ["endsAt"],
      message: "Fim precisa ser posterior ao início." });
  }
  if (value.active && (!value.discountPercent || !value.startsAt || !value.endsAt)) {
    context.addIssue({ code: "custom", path: ["active"],
      message: "Para ativar, informe percentual, início e fim da vigência." });
  }
});

export const promotionDraftUpdateSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  discountPercent: percentage.optional(),
  startsAt: date.optional(),
  endsAt: date.optional(),
  active: z.boolean().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, "Informe ao menos um campo.");

export type PromotionDraftCreateInput = z.infer<typeof promotionDraftCreateSchema>;
export type PromotionDraftUpdateInput = z.infer<typeof promotionDraftUpdateSchema>;
