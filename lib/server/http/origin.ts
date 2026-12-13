import type { NextRequest } from "next/server";
import { env } from "@/lib/config/env";

/**
 * Public base URL for links in emails and for the payment gateway's return
 * addresses.
 *
 * On Vercel it is the address the request came in on: Vercel only routes
 * hosts that belong to this project, so it cannot be forged, and it is always
 * a site that exists (a configured URL that went stale once sent payers back
 * to a dead address). Elsewhere the configured app URL wins, because a Host
 * header behind an unknown proxy is not to be trusted.
 */
export function publicOrigin(req: NextRequest): string {
  const own = req.nextUrl.origin;
  const origin = env.VERCEL === "1" ? own : env.NEXT_PUBLIC_APP_URL || own;
  return origin.replace(/\/+$/, "");
}
