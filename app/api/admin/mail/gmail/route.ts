import { json, parseBody, publicOrigin, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { connectGmailSchema, disconnectGmail, startGmailConnect } from "@/features/mail";
import type { ConnectGmailResponse, MailSettingsResponse } from "@/types/api";

/** Save the Google OAuth client and answer with Google's consent page to open. */
export const POST = route(async req => {
  const actor = await requirePermission(req, "settings.manage");
  const input = parseBody(connectGmailSchema, await readBody(req));
  const body: ConnectGmailResponse = { url: await startGmailConnect(input, publicOrigin(req), actor.id) };
  return json(body);
});

/** Disconnect the Gmail account. */
export const DELETE = route(async req => {
  const actor = await requirePermission(req, "settings.manage");
  const body: MailSettingsResponse = { mail: await disconnectGmail(actor.id) };
  return json(body);
});
