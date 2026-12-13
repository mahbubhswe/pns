// The hosting platform refuses any request over about 4.5 MB, and a phone
// photo is often bigger than that on its own. Photos are therefore made
// smaller in the browser before the application is sent.

/** Everything in one application (both documents) must fit in this. */
export const MAX_UPLOAD_TOTAL = 4 * 1024 * 1024;

const SKIP_BELOW = 700 * 1024; // already small: leave it alone

/** A JPEG no longer than `maxSide` pixels. PDFs, small files and anything unreadable come back unchanged. */
export async function shrinkImage(file: File, maxSide = 1800, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= SKIP_BELOW) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // White behind transparent PNGs, which JPEG would otherwise turn black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/** Null when the files fit; otherwise what to tell the applicant. */
export function tooBigMessage(files: Array<File | null>): string | null {
  const total = files.reduce((n, f) => n + (f?.size ?? 0), 0);
  if (total <= MAX_UPLOAD_TOTAL) return null;
  return `Your documents are ${mb(total)} MB together; the most we can take is ${mb(MAX_UPLOAD_TOTAL)} MB. Please upload a smaller PDF, or a photo of the document instead.`;
}
