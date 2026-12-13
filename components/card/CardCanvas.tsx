"use client";

// The card itself, drawn on a canvas. In the template editor it is interactive:
// click a detail to select it, drag it (or use the arrow keys) to place it.
import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Box } from "@mui/material";
import type { CardData, CardFieldKey, CardTemplateShape } from "@/lib/shared/card";
import { drawCard, type CardBox } from "./draw";

type Props = {
  template: CardTemplateShape;
  data: CardData;
  /** What the QR code says (the card's own link). */
  qrText: string;
  /** Gives the canvas to the parent, e.g. to save the card as an image. */
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  /** Called once the card is fully drawn (image and QR code included). */
  onReady?: () => void;
  edit?: {
    selected: CardFieldKey | null;
    onSelect: (key: CardFieldKey | null) => void;
    /** New position in % of the card. */
    onMove: (key: CardFieldKey, x: number, y: number) => void;
  };
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));

export default function CardCanvas({ template, data, qrText, canvasRef, onReady, edit }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const boxes = useRef<CardBox[]>([]);
  const drag = useRef<{ key: CardFieldKey; dx: number; dy: number } | null>(null);
  const [bg, setBg] = useState<{ src: string; img: HTMLImageElement | null } | null>(null);
  const [qr, setQr] = useState<HTMLCanvasElement | null>(null);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);

  const src = template.background;
  useEffect(() => {
    let live = true;
    if (!src) return;
    loadImage(src).then(img => live && setBg({ src, img }));
    return () => {
      live = false;
    };
  }, [src]);

  useEffect(() => {
    let live = true;
    QRCode.toCanvas(qrText || " ", { margin: 0, width: 640, errorCorrectionLevel: "M" })
      .then(c => live && setQr(c))
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [qrText]);

  const background = src && bg?.src === src ? bg.img : null;
  const waiting = Boolean(src) && bg?.src !== src;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !fontsReady || waiting) return;
    boxes.current = drawCard(canvas, template, data, {
      background,
      qr,
      fontFamily: getComputedStyle(document.body).fontFamily || "sans-serif",
      selected: edit?.selected ?? null,
      placeholders: Boolean(edit),
    });
    if (qr) onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, data, background, qr, fontsReady, waiting, edit?.selected]);

  /** Pointer position in canvas pixels. */
  const at = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * template.width, y: ((e.clientY - r.top) / r.height) * template.height };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!edit) return;
    const p = at(e);
    const pad = template.height * 0.02;
    // Topmost first: later details are drawn over earlier ones.
    const hit = [...boxes.current].reverse().find(b => p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad);
    edit.onSelect(hit ? hit.key : null);
    if (!hit) return;
    const f = template.fields.find(i => i.key === hit.key);
    if (!f) return;
    drag.current = { key: hit.key, dx: p.x - (f.x / 100) * template.width, dy: p.y - (f.y / 100) * template.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!edit || !drag.current) return;
    const p = at(e);
    edit.onMove(drag.current.key, clamp(((p.x - drag.current.dx) / template.width) * 100), clamp(((p.y - drag.current.dy) / template.height) * 100));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!edit?.selected) return;
    const step = e.shiftKey ? 2 : 0.5;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    const f = template.fields.find(i => i.key === edit.selected);
    if (!move || !f) return;
    e.preventDefault();
    edit.onMove(f.key, clamp(f.x + move[0]), clamp(f.y + move[1]));
  };

  return (
    <Box
      component="canvas"
      ref={(el: HTMLCanvasElement | null) => {
        ref.current = el;
        if (canvasRef) canvasRef.current = el;
      }}
      width={template.width}
      height={template.height}
      role="img"
      aria-label={edit ? "Card preview. Click a detail and drag it, or use the arrow keys, to place it." : `Card for ${data.name}`}
      tabIndex={edit ? 0 : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={onKeyDown}
      sx={{
        display: "block",
        width: "100%",
        height: "auto",
        aspectRatio: `${template.width} / ${template.height}`,
        borderRadius: "inherit",
        ...(edit && { cursor: "move", touchAction: "none", outline: "none", "&:focus-visible": { boxShadow: theme => `0 0 0 3px ${theme.palette.primary.main}` } }),
      }}
    />
  );
}
