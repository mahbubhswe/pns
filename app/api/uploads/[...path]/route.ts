import { route } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http/errors";
import { readStoredFile } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

type Params = { path: string[] };

/**
 * Public uploads (photos, covers, site documents) on our own server.
 *
 * `next start` only serves files that were in `public/` at build time, so a
 * photo uploaded later would 404. `next.config.ts` rewrites `/uploads/*` here
 * when no built file matches. Personal documents are never in this folder
 * (they live in PRIVATE_UPLOAD_DIR and go through /api/files).
 */
export const GET = route<Params>(async (_req, { params }) => {
  const parts = (params.path ?? []).map(p => decodeURIComponent(p));
  if (!parts.length || parts.some(p => p === ".." || p.includes("/") || p.includes("\\"))) throw ApiError.notFound("File not found");

  const file = await readStoredFile(`/uploads/${parts.join("/")}`);
  if (!file) throw ApiError.notFound("File not found");

  const headers = new Headers({
    "Content-Type": file.contentType,
    // Upload names are unique (timestamp + random), so they never change.
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  if (file.size) headers.set("Content-Length", String(file.size));
  return new Response(file.body as BodyInit, { status: 200, headers });
});
