import { assertFileSize, assertMimeType, isImageMime, isImageOrPdfMime, json, parseIdParam, parseMultipart, requireFile, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { persistPrivateUpload, persistUpload } from "@/lib/server/storage";
import { UPLOAD_LIMITS } from "@/lib/config/constants";
import { memberDocumentSchema, setMemberDocument, toMemberDto } from "@/features/membership";
import type { MemberMutationResponse } from "@/types/api";

type Params = { id: string };

/** Staff: upload a member's photo, ownership proof, NID or NOC (e.g. for members imported from the old list). */
export const POST = route<Params>(async (req, { params }) => {
  await requirePermission(req, "members.manage");
  const id = parseIdParam(params.id);
  const { fields, files } = await parseMultipart(req);
  const { kind } = memberDocumentSchema.parse(fields);
  const file = requireFile(files, "file");
  assertMimeType(file, kind === "photo" ? isImageMime : isImageOrPdfMime, kind === "photo" ? "The photo must be an image" : "Upload an image or a PDF");
  assertFileSize(file, UPLOAD_LIMITS.documentBytes);
  // The photo is shown around the site; the NID and ownership proof are personal and kept private.
  const url =
    kind === "photo"
      ? await persistUpload(file, { label: "ownerPhoto" })
      : await persistPrivateUpload(file, { label: kind === "proof" ? "ownershipProof" : kind });
  const member = await setMemberDocument(id, kind, url);
  const body: MemberMutationResponse = { ok: true, member: toMemberDto(member) };
  return json(body);
});
