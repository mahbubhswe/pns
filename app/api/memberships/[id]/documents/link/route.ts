import { ApiError, json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { persistPrivateUpload, persistUpload } from "@/lib/server/storage";
import { fetchDriveFile, memberDocumentLinkSchema, setMemberDocument, toMemberDto } from "@/features/membership";
import type { MemberMutationResponse } from "@/types/api";

type Params = { id: string };

/** Staff: put a member's document on file from a Google Drive link (used by the import). */
export const POST = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.manage");
  const id = parseIdParam(params.id);
  const { kind, url } = parseBody(memberDocumentLinkSchema, await readBody(req));
  const file = await fetchDriveFile(url, kind);
  if (kind === "photo" && !file.type.startsWith("image/")) throw ApiError.badRequest("The photo must be an image");
  const stored =
    kind === "photo" ? await persistUpload(file, { label: "ownerPhoto" }) : await persistPrivateUpload(file, { label: kind === "proof" ? "ownershipProof" : kind });
  const member = await setMemberDocument(id, kind, stored);
  const body: MemberMutationResponse = { ok: true, member: toMemberDto(member) };
  return json(body);
});
