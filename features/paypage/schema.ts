import { z } from "zod";
import { PAY_FIELD_TYPES, PAY_PAGE_LIMITS } from "@/lib/shared/paypage";

const id = z.string().trim().min(1).max(40);
const label = z.string().trim().min(1, "A name is required").max(80);

const optionSchema = z.object({
  id,
  label,
  amount: z.coerce.number().int("Amount must be a whole number").min(1, "Amount must be at least 1").max(10_000_000),
});

const fieldSchema = z
  .object({
    id,
    label,
    type: z.enum(PAY_FIELD_TYPES),
    required: z.boolean().default(false),
    choices: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  })
  .refine(f => f.type !== "select" || f.choices.length >= 2, { message: "A dropdown needs at least two choices", path: ["choices"] });

const unique = <T extends { id: string }>(items: T[]) => new Set(items.map(i => i.id)).size === items.length;

/** Dashboard: create or replace a payment page. */
export const savePayPageSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Link name: small letters, numbers and dashes only (e.g. milonmela-2027)")
    .min(3, "Link name is too short")
    .max(60),
  title: z.string().trim().min(1, "Title is required").max(160),
  coverImage: z
    .string()
    .trim()
    .max(1000)
    .refine(v => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v), "Must be an uploaded image URL")
    .transform(v => (v === "" ? null : v))
    .nullish(),
  description: z.string().trim().max(5000).default(""),
  options: z.array(optionSchema).min(1, "Add at least one price option").max(PAY_PAGE_LIMITS.options).refine(unique, "Duplicate option"),
  fields: z.array(fieldSchema).max(PAY_PAGE_LIMITS.fields).refine(unique, "Duplicate field").default([]),
  allowQuantity: z.boolean().default(true),
  membersOnly: z.boolean().default(false),
  isOpen: z.boolean().default(true),
  closesAt: z
    .union([z.literal(""), z.string()])
    .nullish()
    .transform(v => (v ? new Date(v) : null))
    .refine(d => d === null || !Number.isNaN(d.getTime()), "Invalid closing date"),
  maxQuantity: z
    .union([z.literal(""), z.coerce.number().int().min(1).max(1_000_000)])
    .nullish()
    .transform(v => (v === "" || v === null || v === undefined ? null : v)),
  thankYou: z.string().trim().max(1000).default(""),
  category: z.string().trim().max(60).default(""),
  eventDate: z
    .union([z.literal(""), z.string()])
    .nullish()
    .transform(v => (v ? new Date(v) : null))
    .refine(d => d === null || !Number.isNaN(d.getTime()), "Invalid event date"),
  venue: z.string().trim().max(160).default(""),
  cardTemplateId: z
    .union([z.literal(""), z.coerce.number().int().positive()])
    .nullish()
    .transform(v => (v === "" || v === null || v === undefined ? null : v)),
});
export type SavePayPageInput = z.infer<typeof savePayPageSchema>;

/** The gate screen: whatever its scanner read (a card link, or only the token). */
export const gateScanSchema = z.object({ code: z.string().trim().min(1).max(600) });

/** Public: a visitor's submission. Prices are never accepted from the client. */
export const submitPayPageSchema = z.object({
  name: z.string().trim().min(1, "Your name is required").max(120),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine(v => v.replace(/\D/g, "").length >= 10, "Enter a valid phone number"),
  email: z
    .union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")])
    .nullish()
    .transform(v => (v ? v : null)),
  items: z
    .array(z.object({ optionId: id, qty: z.coerce.number().int().min(1).max(PAY_PAGE_LIMITS.maxQty) }))
    .min(1, "Choose what you are paying for")
    .max(PAY_PAGE_LIMITS.options),
  answers: z.record(z.string().max(40), z.string().trim().max(300)).default({}),
});
export type SubmitPayPageInput = z.infer<typeof submitPayPageSchema>;
