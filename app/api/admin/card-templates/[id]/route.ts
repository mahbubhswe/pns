import { json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { deleteCardTemplate, getCardTemplate, saveCardTemplateSchema, updateCardTemplate } from "@/features/card";
import type { CardTemplateResponse } from "@/types/api";

type Params = { id: string };

export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const body: CardTemplateResponse = { ok: true, template: await getCardTemplate(parseIdParam(params.id)) };
  return json(body);
});

export const PUT = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const input = parseBody(saveCardTemplateSchema, await readBody(req));
  const body: CardTemplateResponse = { ok: true, template: await updateCardTemplate(parseIdParam(params.id), input) };
  return json(body);
});

export const DELETE = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  await deleteCardTemplate(parseIdParam(params.id));
  return json({ ok: true });
});
