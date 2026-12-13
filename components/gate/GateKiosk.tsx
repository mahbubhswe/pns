"use client";

// The unattended gate: a tablet at the entrance. People hold their card's QR
// code up to the camera; the screen answers in a second with a full-screen
// green "welcome" or a red reason, a sound, and is ready for the next person.
// A USB/Bluetooth QR scanner (which types what it reads) works too.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Box, Button, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CancelRounded from "@mui/icons-material/CancelRounded";
import CameraswitchRounded from "@mui/icons-material/CameraswitchRounded";
import FullscreenRounded from "@mui/icons-material/FullscreenRounded";
import VolumeUpRounded from "@mui/icons-material/VolumeUpRounded";
import VolumeOffRounded from "@mui/icons-material/VolumeOffRounded";
import { ApiClientError, apiPost } from "@/lib/api";
import type { GateScanResponse, GateStats } from "@/types/api";

type Facing = "user" | "environment";
type Detector = { detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>> };
type Shown = { tone: "ok" | "warn" | "bad"; title: string; bangla: string; scan?: GateScanResponse };

/** How long an answer stays on screen before the gate is ready again. */
const HOLD_MS = { ok: 3200, warn: 4500, bad: 4500 } as const;
const SCAN_EVERY_MS = 180;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });

function answerFor(r: GateScanResponse): Shown {
  switch (r.result) {
    case "ok":
      return { tone: "ok", title: "Welcome", bangla: "স্বাগতম", scan: r };
    case "used":
      return { tone: "warn", title: `Already used${r.checkedInAt ? ` at ${timeOf(r.checkedInAt)}` : ""}`, bangla: "এই কার্ড আগেই ব্যবহার হয়েছে", scan: r };
    case "unpaid":
      return { tone: "bad", title: "This card is not paid for", bangla: "এই কার্ডের পেমেন্ট হয়নি", scan: r };
    case "other":
      return { tone: "bad", title: `This card is for another event${r.cardEvent ? `: ${r.cardEvent}` : ""}`, bangla: "এই কার্ড অন্য অনুষ্ঠানের" };
    default:
      return { tone: "bad", title: "This is not a valid card", bangla: "কার্ডটি সঠিক নয়" };
  }
}

const TONE = { ok: "#0B7A4B", warn: "#B25E00", bad: "#B3261E" } as const;

export default function GateKiosk({ pageId, initial }: { pageId: number; initial: GateStats }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const frame = useRef<HTMLCanvasElement | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const busy = useRef(false);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const typed = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const [stats, setStats] = useState(initial);
  const [shown, setShown] = useState<Shown | null>(null);
  const [facing, setFacing] = useState<Facing>("user");
  const [sound, setSound] = useState(true);
  const [camera, setCamera] = useState<"starting" | "on" | "blocked">("starting");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("pns-gate-camera");
      if (saved === "user" || saved === "environment") setFacing(saved);
    } catch {}
  }, []);

  const beep = useCallback(
    (good: boolean) => {
      const ctx = audio.current;
      if (!sound || !ctx) return;
      const tones = good ? [880, 1320] : [220, 180, 220];
      tones.forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + i * (good ? 0.13 : 0.2);
        osc.type = good ? "sine" : "square";
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(good ? 0.35 : 0.22, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + (good ? 0.12 : 0.18));
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.22);
      });
    },
    [sound]
  );

  const show = useCallback(
    (s: Shown) => {
      setShown(s);
      beep(s.tone === "ok");
      window.setTimeout(() => {
        setShown(null);
        busy.current = false;
      }, HOLD_MS[s.tone]);
    },
    [beep]
  );

  /** Something was read (by the camera or a plugged-in scanner). */
  const onCode = useCallback(
    async (code: string) => {
      const now = Date.now();
      // One answer at a time, and the same card held in view is not asked about again and again.
      if (busy.current || (code === last.current.code && now - last.current.at < 8000)) return;
      busy.current = true;
      last.current = { code, at: now };
      try {
        const res = await apiPost<GateScanResponse>(`/api/admin/gate/${pageId}`, { code });
        setStats(res.stats);
        show(answerFor(res));
      } catch (err) {
        const signedOut = err instanceof ApiClientError && (err.status === 401 || err.status === 403);
        last.current = { code: "", at: 0 };
        show(
          signedOut
            ? { tone: "bad", title: "This gate screen is signed out. Please tell the organisers.", bangla: "গেট স্ক্রিন বন্ধ আছে, আয়োজকদের জানান" }
            : { tone: "bad", title: "No connection. Please try again.", bangla: "সংযোগ নেই, আবার চেষ্টা করুন" }
        );
      }
    },
    [pageId, show]
  );

  // Camera: read a frame a few times a second.
  useEffect(() => {
    if (!started) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;

    (async () => {
      setCamera("starting");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      } catch {
        if (!stopped) setCamera("blocked");
        return;
      }
      if (stopped || !video.current) return stream.getTracks().forEach(t => t.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      setCamera("on");

      // The browser's own reader where it exists; otherwise a small JavaScript one.
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      let detector: Detector | null = null;
      try {
        detector = Native ? new Native({ formats: ["qr_code"] }) : null;
      } catch {
        detector = null;
      }
      const jsQR = detector ? null : (await import("jsqr")).default;

      const tick = async () => {
        const v = video.current;
        if (stopped || !v) return;
        if (!busy.current && v.readyState >= 2 && v.videoWidth > 0) {
          try {
            if (detector) {
              const found = await detector.detect(v);
              if (found[0]?.rawValue) onCode(found[0].rawValue);
            } else if (jsQR && frame.current) {
              const scale = Math.min(1, 720 / v.videoWidth);
              const w = Math.round(v.videoWidth * scale);
              const h = Math.round(v.videoHeight * scale);
              frame.current.width = w;
              frame.current.height = h;
              const ctx = frame.current.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
                if (hit?.data) onCode(hit.data);
              }
            }
          } catch {
            // A frame that can't be read is simply skipped.
          }
        }
        timer = window.setTimeout(tick, SCAN_EVERY_MS);
      };
      tick();
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(t => t.stop());
    };
  }, [started, facing, onCode]);

  // A plugged-in scanner types the code quickly and ends with Enter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = Date.now();
      if (now - typed.current.at > 400) typed.current.text = "";
      typed.current.at = now;
      if (e.key === "Enter") {
        const text = typed.current.text;
        typed.current.text = "";
        if (text.length >= 32) onCode(text);
      } else if (e.key.length === 1) typed.current.text += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCode]);

  // Keep the screen awake while the gate is open.
  useEffect(() => {
    if (!started) return;
    type Lock = { release(): Promise<void> };
    let lock: Lock | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<Lock> } };
    const hold = () => nav.wakeLock?.request("screen").then(l => (lock = l), () => undefined);
    const onVisible = () => document.visibilityState === "visible" && hold();
    hold();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => undefined);
    };
  }, [started]);

  function start() {
    // Sound and the camera both need a tap first.
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audio.current = new Ctx();
    } catch {}
    setStarted(true);
  }

  function switchCamera() {
    const next: Facing = facing === "user" ? "environment" : "user";
    setFacing(next);
    try {
      localStorage.setItem("pns-gate-camera", next);
    } catch {}
  }

  const s = shown?.scan;
  return (
    <Box sx={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", bgcolor: "#0B1512", color: "#fff", overflow: "hidden", userSelect: "none" }}>
      {/* Event and counter */}
      <Stack direction="row" alignItems="center" spacing={2} sx={{ px: { xs: 2, md: 4 }, py: { xs: 1.5, md: 2 } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontWeight: 800, fontSize: { xs: 20, md: 28 } }}>
            {stats.title}
          </Typography>
          <Typography sx={{ opacity: 0.75, fontVariantNumeric: "tabular-nums" }}>
            {stats.arrivedPeople} of {stats.totalPeople} people in
          </Typography>
        </Box>
        {started && (
          <Stack direction="row" spacing={0.5}>
            <Tooltip title={sound ? "Sound is on" : "Sound is off"}>
              <IconButton onClick={() => setSound(v => !v)} aria-label={sound ? "Turn the sound off" : "Turn the sound on"} sx={{ color: "#fff" }}>
                {sound ? <VolumeUpRounded /> : <VolumeOffRounded />}
              </IconButton>
            </Tooltip>
            <Tooltip title="Use the other camera">
              <IconButton onClick={switchCamera} aria-label="Use the other camera" sx={{ color: "#fff" }}>
                <CameraswitchRounded />
              </IconButton>
            </Tooltip>
            <Tooltip title="Full screen">
              <IconButton onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)} aria-label="Full screen" sx={{ color: "#fff" }}>
                <FullscreenRounded />
              </IconButton>
            </Tooltip>
          </Stack>
        )}
      </Stack>

      {/* Camera */}
      <Box sx={{ flex: 1, minHeight: 0, display: "grid", placeItems: "center", px: { xs: 2, md: 4 }, pb: { xs: 2, md: 3 } }}>
        {!started ? (
          <Stack spacing={2} alignItems="center" sx={{ textAlign: "center", maxWidth: 520 }}>
            <Typography sx={{ fontSize: { xs: 22, md: 28 }, fontWeight: 800 }}>Ready to open the gate?</Typography>
            <Typography sx={{ opacity: 0.8 }}>
              Put this device where people can hold their card up to its camera, allow the camera when asked, and leave this page open. It lets in each paid card once.
            </Typography>
            <Button variant="contained" color="success" size="large" onClick={start} sx={{ minHeight: 56, px: 5, fontSize: 18 }}>
              Start the gate
            </Button>
          </Stack>
        ) : (
          <Stack spacing={{ xs: 1.5, md: 2.5 }} alignItems="center" sx={{ width: "100%", height: "100%" }}>
            <Box sx={{ position: "relative", flex: 1, minHeight: 0, width: "100%", maxWidth: 900, borderRadius: 5, overflow: "hidden", bgcolor: "#000", border: "3px solid rgba(255,255,255,.18)" }}>
              <Box component="video" ref={video} muted playsInline sx={{ width: "100%", height: "100%", objectFit: "cover", transform: facing === "user" ? "scaleX(-1)" : "none" }} />
              {/* Where to hold the code */}
              <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <Box sx={{ width: "min(56%, 56vh)", aspectRatio: "1", borderRadius: 4, border: "4px solid rgba(255,255,255,.85)", boxShadow: "0 0 0 100vmax rgba(0,0,0,.32)" }} />
              </Box>
              {camera !== "on" && (
                <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", p: 3, textAlign: "center", bgcolor: "rgba(0,0,0,.7)" }}>
                  <Typography sx={{ fontSize: 20, fontWeight: 700, maxWidth: 520 }}>
                    {camera === "starting" ? "Starting the camera…" : "The camera is blocked. Allow the camera for this site in the browser's settings, then reload this page."}
                  </Typography>
                </Box>
              )}
            </Box>
            <Box sx={{ textAlign: "center" }}>
              <Typography sx={{ fontSize: { xs: 20, md: 30 }, fontWeight: 800, lineHeight: 1.25 }}>Hold your card&apos;s QR code in front of the camera</Typography>
              <Typography sx={{ fontSize: { xs: 17, md: 24 }, opacity: 0.85, fontFamily: "var(--font-hind), sans-serif" }}>আপনার কার্ডের QR কোড ক্যামেরার সামনে ধরুন</Typography>
            </Box>
          </Stack>
        )}
      </Box>
      <canvas ref={frame} hidden />

      {/* The answer, readable from a few steps away */}
      {shown && (
        <Box role="status" aria-live="assertive" sx={{ position: "absolute", inset: 0, zIndex: 2, display: "grid", placeItems: "center", p: 3, textAlign: "center", bgcolor: TONE[shown.tone], animation: "gateIn .18s ease-out", "@keyframes gateIn": { from: { opacity: 0, transform: "scale(.97)" }, to: { opacity: 1, transform: "none" } }, "@media (prefers-reduced-motion: reduce)": { animation: "none" } }}>
          <Stack spacing={{ xs: 1.5, md: 2.5 }} alignItems="center" sx={{ maxWidth: 1000 }}>
            {s?.photo && shown.tone === "ok" ? (
              <Avatar src={s.photo} alt="" sx={{ width: { xs: 120, md: 180 }, height: { xs: 120, md: 180 }, border: "5px solid rgba(255,255,255,.9)" }} />
            ) : shown.tone === "ok" ? (
              <CheckCircleRounded sx={{ fontSize: { xs: 120, md: 180 } }} />
            ) : (
              <CancelRounded sx={{ fontSize: { xs: 120, md: 180 } }} />
            )}
            <Typography sx={{ fontSize: { xs: 36, md: 64 }, fontWeight: 900, lineHeight: 1.1 }}>{shown.title}</Typography>
            <Typography sx={{ fontSize: { xs: 24, md: 40 }, fontWeight: 700, fontFamily: "var(--font-hind), sans-serif" }}>{shown.bangla}</Typography>
            {s?.name && (
              <Box>
                <Typography sx={{ fontSize: { xs: 26, md: 44 }, fontWeight: 800 }}>{s.name}</Typography>
                <Typography sx={{ fontSize: { xs: 20, md: 30 }, opacity: 0.92 }}>
                  {[s.quantity ? `${s.quantity} ${s.quantity === 1 ? "person" : "people"}` : "", s.items, s.pnsId].filter(Boolean).join(" · ")}
                </Typography>
              </Box>
            )}
          </Stack>
        </Box>
      )}
    </Box>
  );
}
