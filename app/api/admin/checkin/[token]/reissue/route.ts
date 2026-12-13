import { json, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { reissueCard } from "@/features/paypage";
import type { ReissueCardResponse } from "@/types/api";

type Params = { token: string };

/** Replace a card's link and QR code; the old ones stop working. */
export const POST = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const body: ReissueCardResponse = { ok: true, cardToken: await reissueCard(params.token) };
  return json(body);
});
