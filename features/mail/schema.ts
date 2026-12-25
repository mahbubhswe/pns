import { z } from "zod";

/** Dashboard → Site settings → Email. An empty password keeps the saved one. */
export const updateMailSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(200),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(200),
  password: z.string().max(300).optional(),
  fromName: z.string().trim().max(100),
  fromEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid sender email")]),
});
export type UpdateMailInput = z.infer<typeof updateMailSchema>;

export const testMailSchema = z.object({
  to: z.string().trim().email("Enter a valid email address"),
});
