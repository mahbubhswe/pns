// Draws an event card on a canvas: the template's background, then each
// detail at its place. The same code draws the editor's preview and the card
// a payer downloads, so what the admin sees is exactly what people get.
import { CARD_FIELD_LABELS, type CardData, type CardFieldKey, type CardTemplateShape } from "@/lib/shared/card";

/** Where a detail ended up, in canvas pixels (for selecting and dragging in the editor). */
export type CardBox = { key: CardFieldKey; x: number; y: number; w: number; h: number };

export type DrawOptions = {
  background?: CanvasImageSource | null;
  qr?: CanvasImageSource | null;
  fontFamily: string;
  /** Editor: outline this detail. */
  selected?: CardFieldKey | null;
  /** Editor: show the detail's name where its text is empty, so it can still be placed. */
  placeholders?: boolean;
};

/** The built-in design used when a template has no background image. */
function plainBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#FBFAF6";
  ctx.fillRect(0, 0, w, h);
  const band = h * 0.24;
  const g = ctx.createLinearGradient(0, 0, w, band);
  g.addColorStop(0, "#0A4F3E");
  g.addColorStop(1, "#1E8E6E");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, band);
  ctx.fillStyle = "#F4A62A";
  ctx.fillRect(0, band, w, Math.max(3, h * 0.008));
  ctx.strokeStyle = "rgba(18,36,29,.14)";
  ctx.lineWidth = Math.max(2, h * 0.004);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawCard(canvas: HTMLCanvasElement, template: CardTemplateShape, data: CardData, opts: DrawOptions): CardBox[] {
  const W = template.width;
  const H = template.height;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  ctx.clearRect(0, 0, W, H);
  if (opts.background) ctx.drawImage(opts.background, 0, 0, W, H);
  else plainBackground(ctx, W, H);

  const boxes: CardBox[] = [];
  const margin = W * 0.03;

  for (const f of template.fields) {
    const x = (f.x / 100) * W;
    const y = (f.y / 100) * H;

    if (f.key === "qr") {
      const side = (f.size / 100) * H;
      const pad = side * 0.06;
      const left = x - side / 2;
      const top = y - side / 2;
      ctx.fillStyle = "#FFFFFF";
      roundRect(ctx, left, top, side, side, side * 0.06);
      ctx.fill();
      if (opts.qr) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(opts.qr, left + pad, top + pad, side - pad * 2, side - pad * 2);
        ctx.imageSmoothingEnabled = true;
      }
      boxes.push({ key: f.key, x: left, y: top, w: side, h: side });
      continue;
    }

    const value = data[f.key];
    const text = value || (opts.placeholders ? `[${CARD_FIELD_LABELS[f.key]}]` : "");
    if (!text) continue;

    let px = (f.size / 100) * H;
    const room = f.align === "left" ? W - x - margin : f.align === "right" ? x - margin : 2 * Math.min(x, W - x) - margin;
    const font = (size: number) => `${f.bold ? 700 : 500} ${size}px ${opts.fontFamily}`;
    ctx.font = font(px);
    let width = ctx.measureText(text).width;
    // A long name shrinks to fit (down to 55%) instead of running off the card.
    if (room > 0 && width > room) {
      px = Math.max(px * 0.55, (px * room) / width);
      ctx.font = font(px);
      width = ctx.measureText(text).width;
    }
    ctx.fillStyle = value ? f.color : "rgba(128,128,128,.9)";
    ctx.textAlign = f.align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    const left = f.align === "left" ? x : f.align === "right" ? x - width : x - width / 2;
    boxes.push({ key: f.key, x: left, y: y - px * 0.62, w: width, h: px * 1.24 });
  }

  if (opts.selected) {
    const b = boxes.find(i => i.key === opts.selected);
    if (b) {
      const gap = H * 0.012;
      ctx.save();
      ctx.lineWidth = Math.max(2, H * 0.004);
      ctx.setLineDash([H * 0.016, H * 0.01]);
      ctx.strokeStyle = "#FFFFFF";
      ctx.strokeRect(b.x - gap, b.y - gap, b.w + gap * 2, b.h + gap * 2);
      ctx.lineDashOffset = H * 0.013;
      ctx.strokeStyle = "#1565C0";
      ctx.strokeRect(b.x - gap, b.y - gap, b.w + gap * 2, b.h + gap * 2);
      ctx.restore();
    }
  }
  return boxes;
}
