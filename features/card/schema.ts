import { z } from "zod";
import { CARD_FIELD_KEYS, CARD_LIMITS } from "@/lib/shared/card";

const side = z.coerce.number().int().min(CARD_LIMITS.minSide).max(CARD_LIMITS.maxSide);

const fieldSchema = z.object({
  key: z.enum(CARD_FIELD_KEYS),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  size: z.number().min(1).max(90),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Colour must look like #12241D"),
  bold: z.boolean(),
  align: z.enum(["left", "center", "right"]),
});

/** Dashboard: create or replace a card template. */
export const saveCardTemplateSchema = z.object({
  name: z.string().trim().min(1, "Give the template a name").max(100),
  background: z
    .string()
    .trim()
    .max(1000)
    .refine(v => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v), "Must be an uploaded image URL")
    .transform(v => (v === "" ? null : v))
    .nullish(),
  width: side,
  height: side,
  fields: z
    .array(fieldSchema)
    .min(1, "Put at least one detail on the card")
    .max(CARD_FIELD_KEYS.length)
    .refine(list => new Set(list.map(f => f.key)).size === list.length, "A detail is on the card twice"),
});
export type SaveCardTemplateInput = z.infer<typeof saveCardTemplateSchema>;
