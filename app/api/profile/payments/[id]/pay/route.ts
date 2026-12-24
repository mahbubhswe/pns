import { json, parseBody, parseIdParam, publicOrigin, readBody, route } from "@/lib/server/http";
import { payMethodSchema } from "@/features/payment";
import { requireMember } from "@/lib/server/auth";
import { resumePagePayment } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import type { SubmitPayPageResponse } from "@/types/api";

type Params = { id: string };

/** A member pays one of their own unpaid payments again; answers with the gateway URL. */
export const POST = route<Params>(async (req, { params }) => {
  const member = requireMember(req);
  const { method } = parseBody(payMethodSchema, (await readBody(req).catch(() => null)) ?? {});
  const { site } = await getPublicSettings();
  const body: SubmitPayPageResponse = await resumePagePayment(parseIdParam(params.id), member.sub, publicOrigin(req), site.name, method);
  return json(body);
});
