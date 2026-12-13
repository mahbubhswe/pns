import { NextResponse } from "next/server";
import { route } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http/errors";
import { getCardBackground } from "@/features/paypage";

type Params = { token: string };

/**
 * A card's background image, served from this site's own origin so the browser
 * can draw it on a canvas and save the finished card as an image.
 */
export const GET = route<Params>(async (req, { params }) => {
  const url = await getCardBackground(params.token);
  if (!url) throw ApiError.notFound("No such card.");
  // Files stored on this server are already same-origin.
  if (url.startsWith("/")) return NextResponse.redirect(new URL(url, req.nextUrl.origin), 307);
  const upstream = await fetch(url);
  if (!upstream.ok || !upstream.body) throw ApiError.notFound("The card's image is missing.");
  const type = upstream.headers.get("content-type") || "image/png";
  if (!type.startsWith("image/")) throw ApiError.notFound("The card's image is missing.");
  return new NextResponse(upstream.body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=300" } });
});
