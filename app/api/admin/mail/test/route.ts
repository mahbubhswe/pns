import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { sendTestMail, testMailSchema } from "@/features/mail";
import { getPublicSettings } from "@/features/settings";
import type { TestMailResponse } from "@/types/api";

/** Send a test email with the settings in use now. */
export const POST = route(async req => {
  await requirePermission(req, "settings.manage");
  const { to } = parseBody(testMailSchema, await readBody(req));
  const { site } = await getPublicSettings();
  const body: TestMailResponse = { ok: true, ...(await sendTestMail(to, site.name)) };
  return json(body);
});
