// Fetching a member's document from a Google Drive link (used by the import,
// whose sheets hold Drive links instead of files). Only Google Drive is
// accepted, and the download address is built from the file id, so this can't
// be pointed at any other server.
import { ApiError } from "@/lib/server/http/errors";
import { UPLOAD_LIMITS } from "@/lib/config/constants";

const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);
const ID = /^[A-Za-z0-9_-]{10,200}$/;
const TIMEOUT_MS = 30_000;

/** The file id in /open?id=…, /file/d/…/view, /uc?id=… links; null for anything else. */
export function driveFileId(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !DRIVE_HOSTS.has(url.hostname)) return null;
  const id = url.searchParams.get("id") ?? url.pathname.match(/\/d\/([^/]+)/)?.[1] ?? null;
  return id && ID.test(id) ? id : null;
}

/** What the bytes are, whatever Drive says: JPEG, PNG, WebP, GIF or PDF. */
function sniff(bytes: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: "image/png", ext: "png" };
  if (starts(0x25, 0x50, 0x44, 0x46)) return { mime: "application/pdf", ext: "pdf" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { mime: "image/gif", ext: "gif" };
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

/**
 * Download a Drive file shared as "Anyone with the link". Throws a 400 with a
 * short reason the import can show (not shared, not an image/PDF, too large).
 */
export async function fetchDriveFile(link: string, label: string, fetcher: typeof fetch = fetch): Promise<File> {
  const id = driveFileId(link);
  if (!id) throw ApiError.badRequest("Not a Google Drive file link");
  let res: Response;
  try {
    res = await fetcher(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw ApiError.badRequest("Google Drive did not answer; try again");
  }
  if (res.status === 404) throw ApiError.badRequest("File not found on Google Drive");
  if (!res.ok) throw ApiError.badRequest(`Google Drive refused (${res.status})`);
  // A sign-in or "request access" page instead of the file: it isn't shared.
  if ((res.headers.get("content-type") || "").includes("text/html")) throw ApiError.badRequest("File is not shared (set it to 'Anyone with the link')");
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > UPLOAD_LIMITS.documentBytes) throw ApiError.badRequest("File is larger than 10 MB");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > UPLOAD_LIMITS.documentBytes) throw ApiError.badRequest("File is larger than 10 MB");
  const kind = sniff(bytes);
  if (!kind) throw ApiError.badRequest("Not an image or PDF");
  return new File([bytes], `${label}.${kind.ext}`, { type: kind.mime });
}
