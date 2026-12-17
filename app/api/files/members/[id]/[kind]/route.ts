import { parseIdParam, route } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http/errors";
import { getAdminFromRequest, getMemberFromRequest } from "@/lib/server/auth";
import { readStoredFile } from "@/lib/server/storage";
import { loadAdminContext } from "@/features/access";
import { getMemberFileUrl } from "@/features/membership";
import { hasPermission } from "@/lib/shared/permissions";
import { PRIVATE_MEMBER_FILES, type PrivateMemberFile } from "@/lib/shared/membership";

export const dynamic = "force-dynamic";

type Params = { id: string; kind: string };

/**
 * A member's personal document (NID, ownership proof, payment receipt).
 * Opens only for that member, or for staff who may view members.
 */
export const GET = route<Params>(async (req, { params }) => {
  const id = parseIdParam(params.id);
  if (!(params.kind in PRIVATE_MEMBER_FILES)) throw ApiError.notFound("File not found");
  const kind = params.kind as PrivateMemberFile;

  const member = getMemberFromRequest(req);
  let allowed = member?.sub === id;
  if (!allowed) {
    const claims = getAdminFromRequest(req);
    const admin = claims ? await loadAdminContext(claims.sub) : null;
    allowed = Boolean(admin && hasPermission(admin.permissions, "members.view"));
  }
  if (!allowed) throw member || getAdminFromRequest(req) ? ApiError.forbidden("You can't open this file.") : ApiError.unauthorized("Please sign in to open this file.");

  const url = await getMemberFileUrl(id, kind);
  const file = url ? await readStoredFile(url) : null;
  if (!file) throw ApiError.notFound("File not found");

  const ext = (url?.split("?")[0].match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? "").toLowerCase();
  const headers = new Headers({
    "Content-Type": file.contentType,
    "Content-Disposition": `inline; filename="${kind}-${id}${ext}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (file.size) headers.set("Content-Length", String(file.size));
  return new Response(file.body as BodyInit, { status: 200, headers });
});
