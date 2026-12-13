import { cutWhiteSurround } from "@/lib/shared/cutout";

const MAX_SIDE = 1400;

/**
 * For the hero advertisement: a poster saved on a white background (JPEG, or
 * a PNG without transparency) comes back as a trimmed image with the white
 * made transparent. Anything else comes back untouched.
 */
export async function cutoutFile(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const image = ctx.getImageData(0, 0, w, h);
    const box = cutWhiteSurround(image.data, w, h);
    if (!box.changed) return file;

    const out = document.createElement("canvas");
    out.width = box.width;
    out.height = box.height;
    out.getContext("2d")?.putImageData(image, -box.left, -box.top);
    // WebP keeps transparency at a fraction of a PNG's size; browsers that cannot write it give PNG.
    const blob = await new Promise<Blob | null>(done => out.toBlob(done, "image/webp", 0.92));
    if (!blob) return file;
    const ext = blob.type === "image/webp" ? "webp" : "png";
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-cutout.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}
