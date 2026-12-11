import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { getMailSettings, updateMailSchema, updateMailSettings } from "@/features/mail";
import type { MailSettingsResponse } from "@/types/api";

/** Email (SMTP) settings. The password is write-only. */
export const GET = route(async req => {
  await requirePermission(req, "settings.manage");
  const body: MailSettingsResponse = { mail: await getMailSettings() };
  return json(body);
});

export const PUT = route(async req => {
  const actor = await requirePermission(req, "settings.manage");
  const input = parseBody(updateMailSchema, await readBody(req));
  const body: MailSettingsResponse = { mail: await updateMailSettings(input, actor.id) };
  return json(body);
});
