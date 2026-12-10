import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { createPayPage, listPayPages, savePayPageSchema } from "@/features/paypage";
import type { PayPageResponse, PayPagesResponse } from "@/types/api";

export const dynamic = "force-dynamic";

export const GET = route(async req => {
  await requirePermission(req, "paypages.manage");
  const body: PayPagesResponse = { pages: await listPayPages() };
  return json(body);
});

export const POST = route(async req => {
  const actor = await requirePermission(req, "paypages.manage");
  const input = parseBody(savePayPageSchema, await readBody(req));
  const body: PayPageResponse = { ok: true, page: await createPayPage(input, actor.id) };
  return json(body, 201);
});
