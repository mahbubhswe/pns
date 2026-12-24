import { json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { memberPasswordSchema, setMemberPassword } from "@/features/membership";

type Params = { id: string };

/** Staff: set a member's password for them (members without a working email). */
export const PUT = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.manage");
  const { password } = parseBody(memberPasswordSchema, await readBody(req));
  await setMemberPassword(parseIdParam(params.id), password);
  return json({ ok: true });
});
