import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { createCardTemplate, listCardTemplates, saveCardTemplateSchema } from "@/features/card";
import type { CardTemplateResponse, CardTemplatesResponse } from "@/types/api";

/** Card designs that payment pages can hand out. */
export const GET = route(async req => {
  await requirePermission(req, "paypages.manage");
  const body: CardTemplatesResponse = { templates: await listCardTemplates() };
  return json(body);
});

export const POST = route(async req => {
  await requirePermission(req, "paypages.manage");
  const input = parseBody(saveCardTemplateSchema, await readBody(req));
  const body: CardTemplateResponse = { ok: true, template: await createCardTemplate(input) };
  return json(body, 201);
});
