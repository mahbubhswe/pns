import {
  ApiError,
  assertFileSize,
  assertMimeType,
  isImageOrPdfMime,
  json,
  parseMultipart,
  pickFile,
  preflight,
  publicOrigin,
  route,
  type ParsedMultipart,
} from "@/lib/server/http";
import { persistPrivateUpload, persistUpload } from "@/lib/server/storage";
import { UPLOAD_LIMITS } from "@/lib/config/constants";
import { logger } from "@/lib/server/logger";
import { noteActor } from "@/lib/server/activity";
import { registerMember, registerMemberSchema } from "@/features/membership";
import { chargeFor, getActiveGateway, startPayment } from "@/features/payment";
import { getSettings } from "@/features/settings";
import { feeForPaymentMethod } from "@/lib/shared/settings";
import { nocRequired } from "@/lib/shared/membership";
import type { RegisterMemberResponse } from "@/types/api";

const CORS_METHODS = ["POST", "OPTIONS"];

async function persistOptional(
  files: ParsedMultipart["files"],
  field: string,
  label: string,
  accept: (mime: string) => boolean,
  personal = false
): Promise<string | null> {
  const file = pickFile(files, field);
  if (!file) return null;
  assertMimeType(file, accept, `${field} must be an image or PDF`);
  assertFileSize(file, UPLOAD_LIMITS.documentBytes);
  return personal ? persistPrivateUpload(file, { label }) : persistUpload(file, { label });
}

export const OPTIONS = preflight(CORS_METHODS);

/**
 * Public membership registration (multipart form + document uploads).
 * The application is saved as unpaid and the applicant is sent to the payment
 * gateway; the confirmation email goes out once the payment is confirmed.
 */
export const POST = route(
  async req => {
    const settings = await getSettings();
    if (!settings.registration.open) throw ApiError.forbidden(settings.registration.closedMessage);
    const gw = await getActiveGateway();
    if (!gw) throw ApiError.forbidden("Online payment is not set up yet, so applications can't be taken right now. Please try again later.");

    const { fields, files } = await parseMultipart(req);

    // Validate text fields before touching storage so bad input never leaves orphan files.
    const input = registerMemberSchema.parse(fields);
    // Checked before anything is saved: an application must not be left behind by a missing choice.
    const payMethod = typeof fields.payMethod === "string" ? fields.payMethod : null;
    chargeFor(gw, 0, payMethod);

    const uploaded = {
      ownershipProofFile: await persistOptional(files, "ownershipProofFile", "ownershipProof", isImageOrPdfMime, true),
      ownerPhoto: await persistOptional(files, "ownerPhoto", "ownerPhoto", isImageOrPdfMime),
      nidFile: await persistOptional(files, "nidFile", "nid", isImageOrPdfMime, true),
      nocFile: await persistOptional(files, "nocFile", "noc", isImageOrPdfMime, true),
    };
    if (!uploaded.nidFile) throw ApiError.badRequest("Please upload a photo of your NID card.");
    if (nocRequired(input.membershipType, input.numberOfOwners) && !uploaded.nocFile) throw ApiError.badRequest("Please upload the NOC.");

    const membershipFee = feeForPaymentMethod(settings, "ONLINE", input.membershipType);
    const user = await registerMember(input, uploaded, membershipFee);
    logger.info("Member registered", { userId: user.id });
    noteActor(req, { type: "member", id: user.id, name: [user.ownerNameEnglish, user.applicationRef].filter(Boolean).join(" · ") });

    // If the gateway call fails the application is still saved; the applicant can pay later from /track.
    const paymentUrl = await startPayment(user, publicOrigin(req), settings.site.name, payMethod);

    const body: RegisterMemberResponse = {
      ok: true,
      id: user.id,
      applicationRef: user.applicationRef ?? "",
      paymentUrl,
      message: `Application saved. Your reference number is ${user.applicationRef}. Continue to pay the membership fee online.`,
    };
    return json(body, 201);
  },
  { cors: CORS_METHODS }
);
