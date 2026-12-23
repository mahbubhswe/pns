import { z } from "zod";
import { ACTIVITY_CATEGORY_KEYS } from "@/lib/shared/activity";

export const listActivitySchema = z.object({
  category: z.enum(ACTIVITY_CATEGORY_KEYS).optional(),
  q: z.string().trim().max(80).optional(),
  /** Entries older than this id (the last one already shown). */
  before: z.coerce.number().int().positive().optional(),
});
export type ListActivityInput = z.infer<typeof listActivitySchema>;
