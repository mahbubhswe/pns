import { json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { deletePayPage, getPayPage, savePayPageSchema, updatePayPage } from "@/features/paypage";
import type { PayPageResponse } from "@/types/api";

type Params = { id: string };

export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const body: PayPageResponse = { ok: true, page: await getPayPage(parseIdParam(params.id)) };
  return json(body);
});

export const PUT = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const input = parseBody(savePayPageSchema, await readBody(req));
  const body: PayPageResponse = { ok: true, page: await updatePayPage(parseIdParam(params.id), input) };
  return json(body);
});

export const DELETE = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  await deletePayPage(parseIdParam(params.id));
  return json({ ok: true });
});
