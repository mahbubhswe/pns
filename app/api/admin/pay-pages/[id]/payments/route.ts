import { json, parseIdParam, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { getPayPage, listPagePayments } from "@/features/paypage";
import type { PagePaymentsResponse } from "@/types/api";

type Params = { id: string };

/** Everyone who submitted this page (paid, unpaid and failed), newest first. */
export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, "paypages.manage");
  const id = parseIdParam(params.id);
  const body: PagePaymentsResponse = { page: await getPayPage(id), payments: await listPagePayments(id) };
  return json(body);
});
