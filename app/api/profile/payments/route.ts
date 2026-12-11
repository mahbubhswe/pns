import { json, route } from "@/lib/server/http";
import { requireMember } from "@/lib/server/auth";
import { listMemberPayments } from "@/features/paypage";

/** A member's own payment history. */
export const GET = route(async req => {
  const member = requireMember(req);
  return json(await listMemberPayments(member.sub));
});
