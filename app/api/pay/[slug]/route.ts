import { json, parseBody, publicOrigin, readBody, route } from "@/lib/server/http";
import { requireMember } from "@/lib/server/auth";
import { submitPayPage, submitPayPageSchema } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import type { SubmitPayPageResponse } from "@/types/api";

type Params = { slug: string };

/** A logged-in member pays on a payment page; answers with the gateway URL to pay at. */
export const POST = route<Params>(async (req, { params }) => {
  const member = requireMember(req);
  const input = parseBody(submitPayPageSchema, await readBody(req));
  const { site } = await getPublicSettings();
  const body: SubmitPayPageResponse = await submitPayPage(params.slug, input, { id: member.sub }, publicOrigin(req), site.name);
  return json(body, 201);
});
