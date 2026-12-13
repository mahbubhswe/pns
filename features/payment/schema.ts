import { z } from "zod";

/** Dashboard → Site settings → Online payment. An empty API key keeps the saved one. */
export const updateGatewaySchema = z.object({
  enabled: z.boolean(),
  sandbox: z.boolean(),
  apiKey: z.string().trim().max(400).optional(),
  /** Live API address, in case Moneybag gives one other than the default. */
  liveUrl: z
    .string()
    .trim()
    .max(200)
    .refine(v => v === "" || /^https:\/\/[a-z0-9.-]+$/i.test(v), "The live API address must look like https://api.moneybag.com.bd")
    .default(""),
  /** Cash/bank account that online payments are recorded into (null = don't record automatically). */
  incomeAccountId: z.number().int().positive().nullable().default(null),
  /** Income head for membership fees (null = the "Membership Fee" head). */
  incomeHeadId: z.number().int().positive().nullable().default(null),
});
export type UpdateGatewayInput = z.infer<typeof updateGatewaySchema>;

/** Public "pay now" for an application that is still unpaid: same proof as the tracker. */
export const startPaymentSchema = z.object({
  ref: z.string().trim().toUpperCase().min(1, "Enter your reference number").max(40),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine(v => v.replace(/\D/g, "").length >= 10, "Enter the phone number you used on the form"),
});
export type StartPaymentInput = z.infer<typeof startPaymentSchema>;
