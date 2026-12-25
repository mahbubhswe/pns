import { NextResponse } from "next/server";
import { publicOrigin, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { finishGmailConnect } from "@/features/mail";

/**
 * Google sends the administrator's browser back here after the consent page.
 * Only a logged-in administrator, and only the attempt they started (`state`),
 * can finish a connection. Ends on the email settings with the outcome.
 */
export const GET = route(async req => {
  const actor = await requirePermission(req, "settings.manage");
  const q = req.nextUrl.searchParams;
  const result = await finishGmailConnect({ code: q.get("code"), state: q.get("state"), error: q.get("error") }, actor.id);
  return NextResponse.redirect(`${result.returnTo ?? publicOrigin(req)}/dashboard/settings?tab=email&gmail=${result.why}`, 303);
});
