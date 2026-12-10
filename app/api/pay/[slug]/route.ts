import { json, parseBody, publicOrigin, readBody, route } from "@/lib/server/http";
import { getMemberFromRequest } from "@/lib/server/auth";
import { submitPayPage, submitPayPageSchema } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import type { SubmitPayPageResponse } from "@/types/api";

type Params = { slug: string };

/** Public: submit a payment page's form; answers with the gateway URL to pay at. */
export const POST = route<Params>(async (req, { params }) => {
  const input = parseBody(submitPayPageSchema, await readBody(req));
  const member = getMemberFromRequest(req);
  const { site } = await getPublicSettings();
  const body: SubmitPayPageResponse = await submitPayPage(params.slug, input, member ? { id: member.sub } : null, publicOrigin(req), site.name);
  return json(body, 201);
});
