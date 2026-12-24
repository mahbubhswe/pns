import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { deleteMembers, deleteMembersSchema } from "@/features/membership";
import type { DeleteMembersResponse } from "@/types/api";

/** Staff: delete several member records at once. Destructive: members.delete. */
export const POST = route(async req => {
  await requirePermission(req, "members.delete");
  const { ids } = parseBody(deleteMembersSchema, await readBody(req));
  const deleted = await deleteMembers(ids);
  const body: DeleteMembersResponse = { ok: true, deleted };
  return json(body);
});
