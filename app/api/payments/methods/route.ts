import { json, route } from "@/lib/server/http";
import { listPayChoices } from "@/features/payment";
import type { PayChoicesResponse } from "@/types/api";

/** Public: the ways of paying, each with the total for `amount` (the gateway charge is inside the total). */
export const GET = route(async req => {
  const amount = Number(req.nextUrl.searchParams.get("amount"));
  const body: PayChoicesResponse = { choices: Number.isFinite(amount) && amount > 0 && amount < 1e8 ? await listPayChoices(Math.round(amount)) : [] };
  return json(body);
});
