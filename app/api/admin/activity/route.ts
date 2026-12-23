import { json, parseQuery, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { listActivity, listActivitySchema } from "@/features/activity";

/** The activity log: who did what, newest first. */
export const GET = route(async req => {
  await requirePermission(req, "activity.view");
  return json(await listActivity(parseQuery(listActivitySchema, req.nextUrl.searchParams)));
});
