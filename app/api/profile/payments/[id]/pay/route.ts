import { json, parseIdParam, publicOrigin, route } from "@/lib/server/http";
import { requireMember } from "@/lib/server/auth";
import { resumePagePayment } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import type { SubmitPayPageResponse } from "@/types/api";

type Params = { id: string };

/** A member pays one of their own unpaid payments again; answers with the gateway URL. */
export const POST = route<Params>(async (req, { params }) => {
  const member = requireMember(req);
  const { site } = await getPublicSettings();
  const body: SubmitPayPageResponse = await resumePagePayment(parseIdParam(params.id), member.sub, publicOrigin(req), site.name);
  return json(body);
});
