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

/** "Connect Gmail": the OAuth client from Google Cloud. An empty secret keeps the saved one. */
export const connectGmailSchema = z.object({
  clientId: z.string().trim().min(10, "Enter the client ID from Google Cloud").max(200),
  clientSecret: z.string().trim().max(200).optional(),
  /** The address the dashboard is open on; Google sends the browser back to it. */
  origin: z.string().trim().url().max(200),
});
export type ConnectGmailInput = z.infer<typeof connectGmailSchema>;

export const testMailSchema = z.object({
  to: z.string().trim().email("Enter a valid email address"),
});
