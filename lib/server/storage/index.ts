import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { env, isVercel } from "@/lib/config/env";
import { UPLOAD_FOLDERS } from "@/lib/config/constants";
import type { UploadFile } from "@/lib/server/http/multipart";
import { logger } from "@/lib/server/logger";
import { del as blobDel, get as blobGet, put as blobPut } from "@vercel/blob";

/**
 * File storage abstraction.
 *
 * Two drivers:
 *  - Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set (required on Vercel,
 *    whose filesystem is read-only);
 *  - local disk otherwise (own server / VPS): `public/uploads` for files the
 *    site shows, and `PRIVATE_UPLOAD_DIR` (outside `public/`) for personal
 *    documents, stored as "private:<path>" and read only by our own routes.
 *
 * All upload endpoints go through `persistUpload`, so swapping to S3 or any
 * other provider later is a one-file change.
 */

export type StorageFolder = keyof typeof UPLOAD_FOLDERS;

export type PersistOptions = {
  /** Logical folder (maps to a local directory or blob prefix). */
  folder?: StorageFolder;
  /** Human-readable label embedded in the file name, e.g. "avatar". */
  label: string;
};

/** Store an uploaded file and return its public URL. */
export async function persistUpload(file: UploadFile, options: PersistOptions): Promise<string> {
  const folder = options.folder ?? "general";
  const fileName = buildFileName(file.name, options.label);
  const mimetype = file.type || "application/octet-stream";
  const bytes = Buffer.from(await file.arrayBuffer());

  if (env.BLOB_READ_WRITE_TOKEN) {
    return uploadToBlob(bytes, blobPrefix(folder), fileName, mimetype);
  }

  if (isVercel()) {
    throw new Error(
      "File uploads require BLOB_READ_WRITE_TOKEN when running on Vercel. Configure Vercel Blob and set the token."
    );
  }

  return writeLocal(bytes, folder, fileName);
}

/** Stored-value prefix of personal documents kept on this machine's disk. */
const PRIVATE_SCHEME = "private:";
const privateRoot = () => path.resolve(process.cwd(), env.PRIVATE_UPLOAD_DIR);

const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/** Read a file from disk, never outside `root`. */
function readLocal(root: string, relative: string): StoredFile | null {
  const abs = path.resolve(root, relative);
  if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs)) return null;
  const bytes = new Uint8Array(fs.readFileSync(abs));
  return { body: bytes, contentType: CONTENT_TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream", size: bytes.byteLength };
}

/** Files in a private Blob store can only be read with its token. */
export const isPrivateBlobUrl = (url: string) => /^https:\/\/[^/]+\.private\.blob\.vercel-storage\.com\//i.test(url);

/** True when personal documents go to a private store. */
export const hasPrivateStorage = () => Boolean(env.BLOB_PRIVATE_READ_WRITE_TOKEN);

/**
 * Store a personal document (NID, ownership proof, receipt). It goes to the
 * private Blob store when one is set up, so its URL alone opens nothing; it
 * must then be served through a route that checks who is asking. Without a
 * private store it falls back to `persistUpload`.
 */
export async function persistPrivateUpload(file: UploadFile, options: PersistOptions): Promise<string> {
  const fileName = buildFileName(file.name, options.label);
  if (!env.BLOB_PRIVATE_READ_WRITE_TOKEN) {
    if (env.BLOB_READ_WRITE_TOKEN || isVercel()) return persistUpload(file, options);
    // Own server: a folder the web server doesn't serve.
    const folder = options.folder ?? "general";
    const absDir = path.join(privateRoot(), folder);
    fs.mkdirSync(absDir, { recursive: true });
    fs.writeFileSync(path.join(absDir, fileName), Buffer.from(await file.arrayBuffer()));
    return `${PRIVATE_SCHEME}${folder}/${fileName}`;
  }
  const result = await blobPut(`${blobPrefix(options.folder ?? "general")}/${fileName}`, Buffer.from(await file.arrayBuffer()), {
    access: "private",
    token: env.BLOB_PRIVATE_READ_WRITE_TOKEN,
    contentType: file.type || "application/octet-stream",
    addRandomSuffix: true,
  });
  return result.url;
}

/** Copy an already-stored file into the private store (used to move old documents). */
export async function copyToPrivateStorage(url: string, label: string): Promise<string> {
  if (!env.BLOB_PRIVATE_READ_WRITE_TOKEN) throw new Error("BLOB_PRIVATE_READ_WRITE_TOKEN is not set");
  const file = await readStoredFile(url);
  if (!file) throw new Error(`File not found: ${url}`);
  const bytes = file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer());
  const name = decodeURIComponent(url.split("/").pop() || "file").replace(/^\d+-[0-9a-f]{8}-/, "");
  const result = await blobPut(`${env.BLOB_UPLOAD_PREFIX}/${buildFileName(name, label)}`, Buffer.from(bytes), {
    access: "private",
    token: env.BLOB_PRIVATE_READ_WRITE_TOKEN,
    contentType: file.contentType,
    addRandomSuffix: true,
  });
  return result.url;
}

/** Delete a file from the public Blob store (after it was copied to the private one). */
export async function deletePublicBlob(url: string): Promise<void> {
  if (!env.BLOB_READ_WRITE_TOKEN || !/\.public\.blob\.vercel-storage\.com\//i.test(url)) return;
  await blobDel(url, { token: env.BLOB_READ_WRITE_TOKEN });
}

/**
 * Delete a previously stored file when it lives on local disk. Blob deletions
 * are intentionally not attempted (requires a separate API); callers should
 * treat this as best-effort cleanup.
 */
export function deleteUploadIfLocal(publicUrl: string | null | undefined): void {
  if (!publicUrl || !publicUrl.startsWith("/uploads/")) return;
  const abs = path.join(process.cwd(), "public", publicUrl.replace(/^\/+/, ""));
  const uploadsRoot = path.join(process.cwd(), "public", "uploads");
  if (!abs.startsWith(uploadsRoot)) return; // never escape the uploads dir
  try {
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch (err) {
    logger.warn("Failed to delete local upload", { publicUrl, err });
  }
}

export type StoredFile = { body: ReadableStream<Uint8Array> | Uint8Array; contentType: string; size: number | null };

/**
 * Read back a file previously returned by `persistUpload`, so it can be served
 * from our own origin. Needed for PDFs: Vercel Blob always sends them with
 * `Content-Disposition: attachment`, which makes browsers download instead of
 * preview. Returns null when the file does not exist.
 */
export async function readStoredFile(publicUrl: string): Promise<StoredFile | null> {
  if (publicUrl.startsWith(PRIVATE_SCHEME)) return readLocal(privateRoot(), publicUrl.slice(PRIVATE_SCHEME.length));
  if (isPrivateBlobUrl(publicUrl)) {
    if (!env.BLOB_PRIVATE_READ_WRITE_TOKEN) throw new Error("BLOB_PRIVATE_READ_WRITE_TOKEN is not set");
    const res = await blobGet(publicUrl, { access: "private", token: env.BLOB_PRIVATE_READ_WRITE_TOKEN, useCache: false });
    if (!res || res.statusCode !== 200) return null;
    return { body: res.stream, contentType: res.blob.contentType || "application/octet-stream", size: res.blob.size || null };
  }
  if (/^https:\/\//i.test(publicUrl)) {
    const res = await fetch(publicUrl, { cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok || !res.body) throw new Error(`Failed to fetch stored file (${res.status})`);
    const length = Number(res.headers.get("content-length"));
    return {
      body: res.body,
      contentType: res.headers.get("content-type") || "application/octet-stream",
      size: Number.isFinite(length) && length > 0 ? length : null,
    };
  }

  if (!publicUrl.startsWith("/uploads/")) return null;
  return readLocal(path.join(process.cwd(), "public", "uploads"), publicUrl.replace(/^\/+uploads\/+/, ""));
}

// ---------------------------------------------------------------------------

function buildFileName(originalName: string, label: string): string {
  const original = originalName || "";
  const ext = sanitiseExt(path.extname(original));
  const base = path
    .basename(original, path.extname(original))
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]+/g, "_");
  const unique = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  return `${unique}-${safeLabel}${base ? `-${base}` : ""}${ext}`;
}

function sanitiseExt(ext: string): string {
  const clean = ext.toLowerCase().replace(/[^a-z0-9.]/g, "");
  return clean.startsWith(".") && clean.length <= 8 ? clean : "";
}

function blobPrefix(folder: StorageFolder): string {
  if (folder === "previews") return env.BLOB_PREVIEW_PREFIX || "pns-previews";
  return env.BLOB_UPLOAD_PREFIX;
}

async function uploadToBlob(bytes: Buffer, prefix: string, fileName: string, mimetype: string): Promise<string> {
  const base = env.BLOB_URL.replace(/\/$/, "");
  const uploadUrl = `${base}/${prefix}/${fileName}?access=${env.BLOB_ACCESS_LEVEL}`;

  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${env.BLOB_READ_WRITE_TOKEN}`,
      "Content-Type": mimetype,
    },
    body: new Uint8Array(bytes),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Blob upload failed (${response.status}): ${detail}`);
  }

  const data = (await response.json()) as { url?: string };
  if (!data?.url) throw new Error("Blob upload did not return a URL");
  return data.url;
}

function writeLocal(bytes: Buffer, folder: StorageFolder, fileName: string): string {
  const relDir = UPLOAD_FOLDERS[folder];
  const absDir = path.join(process.cwd(), "public", relDir);
  fs.mkdirSync(absDir, { recursive: true });
  fs.writeFileSync(path.join(absDir, fileName), bytes);
  return `/${relDir}/${fileName}`;
}
