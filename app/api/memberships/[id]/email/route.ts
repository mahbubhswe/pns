import { json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { memberEmailSchema, toMemberDto, updateMemberEmail } from "@/features/membership";
import type { MemberMutationResponse } from "@/types/api";

type Params = { id: string };

/** Staff: change the email a member logs in with. */
export const PUT = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.manage");
  const { email } = parseBody(memberEmailSchema, await readBody(req));
  const member = await updateMemberEmail(parseIdParam(params.id), email);
  const body: MemberMutationResponse = { ok: true, member: toMemberDto(member) };
  return json(body);
});
