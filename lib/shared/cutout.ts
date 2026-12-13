// Cut the plain white surround off a poster so only the artwork shows on the
// hero. Pure pixel work (no DOM), so it can be tested outside the browser.

/** Lightest colour channel at pixel offset `o`: 255 = pure white. */
const lightness = (d: Uint8ClampedArray, o: number) => Math.min(d[o], d[o + 1], d[o + 2]);

const WHITE = 232; // at or above this a pixel counts as surround
const SOFT = 190; // edge pixels fade between SOFT and WHITE (hides JPEG halos)

export type Cutout = { changed: boolean; left: number; top: number; width: number; height: number };

/**
 * Makes the white area connected to the image's edge transparent, in place.
 * White inside the artwork is kept. Does nothing (changed: false) when the
 * image already has transparency or its edge is not white, i.e. it is a
 * photo or a full rectangle poster. Returns the box holding what is left.
 */
export function cutWhiteSurround(d: Uint8ClampedArray, w: number, h: number): Cutout {
  const whole: Cutout = { changed: false, left: 0, top: 0, width: w, height: h };
  if (w < 8 || h < 8) return whole;

  // Edge pixels, clockwise.
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  let white = 0;
  for (const p of edge) {
    if (d[p * 4 + 3] < 250) return whole; // already cut out
    if (lightness(d, p * 4) >= WHITE) white++;
  }
  if (white < edge.length * 0.9) return whole;

  // Flood from the edge through white pixels.
  const gone = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let n = 0;
  const visit = (p: number) => {
    if (!gone[p] && lightness(d, p * 4) >= WHITE) {
      gone[p] = 1;
      stack[n++] = p;
    }
  };
  edge.forEach(visit);
  while (n) {
    const p = stack[--n];
    const x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }

  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (gone[p]) {
        d[p * 4 + 3] = 0;
        continue;
      }
      // Pale pixels touching the removed area fade out instead of leaving a white rim.
      const touches = (x > 0 && gone[p - 1]) || (x < w - 1 && gone[p + 1]) || (y > 0 && gone[p - w]) || (y < h - 1 && gone[p + w]);
      if (touches) {
        const l = lightness(d, p * 4);
        if (l > SOFT) d[p * 4 + 3] = Math.round(255 * (1 - (0.85 * (l - SOFT)) / (WHITE - SOFT)));
      }
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return whole; // nothing but white
  return { changed: true, left, top, width: right - left + 1, height: bottom - top + 1 };
}
