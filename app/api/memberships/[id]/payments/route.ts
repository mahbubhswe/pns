import { json, parseIdParam, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { listMemberPayments } from "@/features/paypage";

type Params = { id: string };

/** Staff: everything this member has paid. */
export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.view");
  return json(await listMemberPayments(parseIdParam(params.id)));
});
