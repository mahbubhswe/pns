import { assertFileSize, assertMimeType, isImageMime, isImageOrPdfMime, json, parseIdParam, parseMultipart, requireFile, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { persistUpload } from "@/lib/server/storage";
import { UPLOAD_LIMITS } from "@/lib/config/constants";
import { memberDocumentSchema, setMemberDocument, toMemberDto } from "@/features/membership";
import type { MemberMutationResponse } from "@/types/api";

type Params = { id: string };

/** Staff: upload a member's photo, ownership proof or NID (e.g. for members imported from the old list). */
export const POST = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.manage");
  const id = parseIdParam(params.id);
  const { fields, files } = await parseMultipart(req);
  const { kind } = memberDocumentSchema.parse(fields);
  const file = requireFile(files, "file");
  assertMimeType(file, kind === "photo" ? isImageMime : isImageOrPdfMime, kind === "photo" ? "The photo must be an image" : "Upload an image or a PDF");
  assertFileSize(file, UPLOAD_LIMITS.documentBytes);
  const url = await persistUpload(file, { label: kind === "photo" ? "ownerPhoto" : kind === "nid" ? "nid" : "ownershipProof" });
  const member = await setMemberDocument(id, kind, url);
  const body: MemberMutationResponse = { ok: true, member: toMemberDto(member) };
  return json(body);
});
