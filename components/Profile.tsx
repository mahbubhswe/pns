"use client";

import React, { useEffect, useRef, useState } from "react";
import { choosePayMethod } from "@/lib/payChoice";
import useSWR from "swr";
import {
  Alert,
  Avatar,
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Skeleton,
  Slider,
  Button,
  Chip,
  CircularProgress,
  Container,
  Link as MLink,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material";
import Link from "next/link";
import PublicHeader from "@/components/PublicHeader";
import type { HomeSection, SiteSettings } from "@/lib/shared/settings";
import { SceneStage } from "@/components/AuthShell";
import { apiGet, apiPost, apiPostForm, errorMessage, isApiClientError } from "@/lib/api";
import PaymentHistory from "@/components/payment/PaymentHistory";
import type { MemberPaymentDto, MemberPaymentsResponse, ProfileResponse, StartPaymentResponse, PublicPostDto, UploadResponse } from "@/types/api";
import NewsCard from "@/components/news/NewsCard";
import ConfirmationNumberRounded from "@mui/icons-material/ConfirmationNumberRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import CardCanvas from "@/components/card/CardCanvas";
import { saveCardImage } from "@/components/card/saveCard";
import { formatDate, formatDateTime, photoSrc } from "@/lib/format";

// `statusCode` is the DB enum (APPROVED | PENDING | REJECTED)
const STATUS_LABEL: Record<string, string> = { APPROVED: "Approved", PENDING: "Pending review", REJECTED: "Not approved" };

export default function Profile({
  site,
  sections,
  notices = [],
}: { site?: SiteSettings["site"]; sections?: HomeSection[]; notices?: PublicPostDto[] } = {}) {
  const { data, error, isLoading, mutate } = useSWR<ProfileResponse>("/api/profile", apiGet);
  const { data: payments } = useSWR<MemberPaymentsResponse>(data?.profile ? "/api/profile/payments" : null, apiGet);
  const [tab, setTab] = useState<"events" | "payments" | "details">("events");
  const [paying, setPaying] = useState<string | null>(null);
  const [payError, setPayError] = useState("");

  /** Pay something that is still unpaid: a payment page, or the membership fee. */
  async function onPay(x: MemberPaymentDto) {
    const me = data?.profile;
    if (!me) return;
    setPaying(x.key);
    setPayError("");
    try {
      // Straight to the gateway: an event payment with its saved choices, or the membership fee.
      const how = await choosePayMethod(x.amount);
      if (!how) return setPaying(null);
      const res = x.paymentId
        ? await apiPost<StartPaymentResponse>(`/api/profile/payments/${x.paymentId}/pay`, how)
        : await apiPost<StartPaymentResponse>("/api/payments/start", { ref: me.applicationRef, phone: me.contactNumber, ...how });
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setPayError(errorMessage(err, "Could not start the payment"));
      setPaying(null);
    }
  }

  async function onLogout() {
    try {
      await apiPost("/api/auth/logout");
    } catch {}
    if (typeof window !== "undefined") window.location.assign("/auth/login");
  }

  /** Leave a staff "log in as" session: sign the member out and go back to their record. */
  async function exitMemberView(memberId: number) {
    try {
      await apiPost("/api/auth/logout");
    } catch {}
    window.location.assign(`/dashboard/membership/${memberId}`);
  }

  if (isLoading)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );

  if (error) {
    const msg = errorMessage(error, "Error");
    const unauth = isApiClientError(error) && error.status === 401;
    return (
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Alert severity="warning" sx={{ borderRadius: 2 }}>
          <Typography variant="subtitle1" gutterBottom>
            {unauth
              ? "Please login to view your profile."
              : "Failed to load profile."}
          </Typography>
          <Typography variant="body2" gutterBottom>
            {msg}
          </Typography>
          {unauth && (
            <Typography variant="body2">
              Go to <Link href="/auth/login">Login</Link>
            </Typography>
          )}
        </Alert>
      </Container>
    );
  }

  const p = data?.profile;
  const events = payments?.payments.filter(x => x.kind === "page" && x.status === "PAID");
  const upcomingCards = events?.filter(e => e.cardUrl && e.event?.upcoming) ?? [];
  if (!p)
    return (
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Alert severity="info">No profile data found.</Alert>
      </Container>
    );

  return (
    <>
      <PublicHeader site={site} sections={sections} />
      {data?.impersonatedBy && (
        <Alert
          severity="warning"
          sx={{ borderRadius: 0, justifyContent: "center", alignItems: "center", fontWeight: 600 }}
          action={
            <Button color="inherit" size="small" variant="outlined" onClick={() => exitMemberView(p.id)} sx={{ fontWeight: 750 }}>
              Exit member view
            </Button>
          }
        >
          Staff view: {data.impersonatedBy.name} is logged in as <b>{p.ownerNameEnglish}</b>. View only, ends after 1 hour.
        </Alert>
      )}
      {/* Who you are, over the neighbourhood scene */}
      <Box sx={{ position: "relative", overflow: "hidden", minHeight: { xs: 230, md: 270 }, display: "flex", alignItems: "flex-end", color: "#fff", bgcolor: "#0B1A14" }}>
        <Box sx={{ position: "absolute", inset: 0 }}>
          <SceneStage index={7} />
        </Box>
        <Box sx={{ position: "absolute", inset: 0, background: "linear-gradient(0deg, rgba(8,20,16,.88) 0%, rgba(8,20,16,.45) 55%, rgba(8,20,16,.15) 100%)" }} />
        <Container maxWidth="lg" sx={{ position: "relative", py: { xs: 3, md: 4 } }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 2, sm: 2.5 }} alignItems={{ xs: "flex-start", sm: "center" }}>
            <Avatar
              src={photoSrc(p.ownerPhoto) || undefined}
              sx={{ width: { xs: 76, md: 96 }, height: { xs: 76, md: 96 }, fontSize: 36, border: "3px solid rgba(255,255,255,.9)" }}
            >
              {p.ownerNameEnglish?.[0]?.toUpperCase() || p.email?.[0]?.toUpperCase()}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h4" sx={{ fontSize: { xs: 24, md: 32 }, fontWeight: 800, lineHeight: 1.2, overflowWrap: "anywhere" }}>
                {p.ownerNameEnglish || "Your profile"}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap sx={{ mt: 0.75, flexWrap: "wrap" }}>
                <Chip
                  size="small"
                  label={STATUS_LABEL[p.statusCode] || p.statusCode}
                  color={p.statusCode === "APPROVED" ? "success" : p.statusCode === "REJECTED" ? "default" : "warning"}
                  sx={p.statusCode === "REJECTED" ? { bgcolor: "rgba(255,255,255,.2)", color: "#fff" } : undefined}
                />
                <Typography variant="body2" sx={{ opacity: 0.9 }}>
                  {[p.pnsId, p.membershipType === "ASSOCIATE" ? "Associate member" : "General member"].filter(Boolean).join(" · ")}
                </Typography>
              </Stack>
            </Box>
            <Stack direction="row" spacing={1}>
              <ChangePhoto mutate={mutate} sx={HERO_BUTTON} />
              <Button size="small" variant="outlined" onClick={onLogout} sx={HERO_BUTTON}>
                Log out
              </Button>
            </Stack>
          </Stack>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: { xs: 3, md: 4 } }}>
        <Stack spacing={{ xs: 3, md: 4 }}>
          {upcomingCards.length > 0 && (
            <Stack spacing={1.5}>
              {upcomingCards.map(e => (
                <EventCardBanner key={e.key} event={e} />
              ))}
            </Stack>
          )}
          <Box>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
              <Tab value="events" label={events?.length ? `Events (${events.length})` : "Events"} />
              <Tab value="payments" label="Payments" />
              <Tab value="details" label="My details" />
            </Tabs>

            {tab === "events" && (
              <Panel>
                {!events ? (
                  <Skeleton variant="rounded" height={56} />
                ) : events.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    You have not joined any event yet.
                  </Typography>
                ) : (
                  events.map((e, i) => (
                    <Stack key={e.key} direction="row" spacing={2} alignItems="center" sx={{ py: 1.25, ...(i > 0 && { borderTop: 1, borderColor: "divider" }) }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{e.title}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                          {[e.event?.date ? formatDateTime(e.event.date) : null, e.event?.venue, e.detail].filter(Boolean).join(" · ")}
                        </Typography>
                      </Box>
                      {e.cardUrl && (
                        <Button variant="contained" size="small" component="a" href={e.cardUrl} target="_blank" rel="noreferrer" sx={{ flexShrink: 0 }}>
                          Download card
                        </Button>
                      )}
                    </Stack>
                  ))
                )}
              </Panel>
            )}

            {tab === "payments" && (
              <Panel>
                {payError && (
                  <Alert severity="error" sx={{ mb: 1.5 }}>
                    {payError}
                  </Alert>
                )}
                <PaymentHistory data={payments} cards={false} onPay={data?.impersonatedBy ? undefined : onPay} paying={paying} />
              </Panel>
            )}

            {tab === "details" && (
              <Panel>
                <Box sx={{ display: "grid", gap: { xs: 2.5, md: 4 }, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(3, minmax(0, 1fr))" } }}>
                  <Group title="Membership">
                    <KV label="PNS ID" value={p.pnsId || "Given after approval"} />
                    <KV label="Reference no." value={p.applicationRef} />
                    {p.membershipType === "ASSOCIATE" && <KV label="Relation" value={`${p.relationToOwner || "—"} of ${p.ownerPnsId || "—"}`} />}
                    <KV label="Member since" value={formatDate(p.createdAt)} />
                  </Group>
                  <Group title="Plot">
                    <KV label="Sector" value={p.sectorNumber} />
                    <KV label="Road" value={p.roadNumber} />
                    <KV label="Plot" value={p.plotNumber} />
                    <KV label="Size" value={p.plotSize} />
                    <KV label="Owners" value={String(p.numberOfOwners)} />
                    <KV
                      label={p.ownershipProofType || "Document"}
                      value={
                        p.ownershipProofFile ? (
                          <MLink component={Link} href={p.ownershipProofFile} target="_blank">
                            View file
                          </MLink>
                        ) : null
                      }
                    />
                  </Group>
                  <Group title="Personal">
                    <KV label="Name (Bangla)" value={p.ownerNameBangla} />
                    <KV label="Phone" value={p.contactNumber} />
                    <KV label="Email" value={p.email} />
                    <KV label="NID" value={p.nidNumber} />
                    <KV label="Occupation" value={p.occupation} />
                    <KV
                      label="NID card"
                      value={
                        p.nidFile ? (
                          <MLink component={Link} href={p.nidFile} target="_blank">
                            View file
                          </MLink>
                        ) : null
                      }
                    />
                    <KV label="Present address" value={p.presentAddress} />
                    <KV label="Permanent address" value={p.permanentAddress} />
                  </Group>
                </Box>
              </Panel>
            )}
          </Box>

            {notices.length > 0 && (
              <Box>
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                  <Typography variant="h6" sx={{ fontWeight: 800 }}>
                    Member notices
                  </Typography>
                  <Button component={Link} href="/news" size="small">
                    All news
                  </Button>
                </Stack>
                <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(3, 1fr)" } }}>
                  {notices.map(n => (
                    <NewsCard key={n.id} post={n} />
                  ))}
                </Box>
              </Box>
            )}
        </Stack>
      </Container>
    </>
  );
}

const HERO_BUTTON = {
  color: "#fff",
  borderColor: "rgba(255,255,255,.55)",
  "&:hover": { borderColor: "#fff", bgcolor: "rgba(255,255,255,.12)" },
} as const;

/** An upcoming event the member has paid for: the card itself, saved in one tap. */
function EventCardBanner({ event: e }: { event: MemberPaymentDto }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const card = e.card;

  async function download() {
    if (card && ready && (await saveCardImage(canvas.current, card.ref))) return;
    // No preview (or the browser refused): the card page can still save or print it.
    setFailed(true);
    if (e.cardUrl) window.open(e.cardUrl, "_blank", "noreferrer");
  }

  return (
    <Stack
      direction={{ xs: "column", md: "row" }}
      spacing={{ xs: 2, md: 3 }}
      alignItems={{ xs: "stretch", md: "center" }}
      sx={{
        p: { xs: 2, md: 2.5 },
        borderRadius: 3,
        color: "#fff",
        background: theme => `linear-gradient(120deg, ${theme.palette.primary.dark} 0%, ${theme.palette.primary.main} 100%)`,
        boxShadow: "0 10px 30px -12px rgba(0,0,0,.35)",
      }}
    >
      {card && (
        <Box
          component="a"
          href={e.cardUrl ?? undefined}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open the card for ${e.title}`}
          sx={{
            display: "block",
            width: { xs: "100%", md: 340 },
            flexShrink: 0,
            borderRadius: 2,
            overflow: "hidden",
            bgcolor: "rgba(255,255,255,.12)",
            boxShadow: "0 12px 28px -10px rgba(0,0,0,.5)",
            transition: "transform .2s",
            "&:hover": { transform: "translateY(-2px)" },
          }}
        >
          <CardCanvas template={card.template} data={card.data} qrText={`${window.location.origin}/card/${card.token}`} canvasRef={canvas} onReady={() => setReady(true)} />
        </Box>
      )}
      <Stack direction="row" spacing={2} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
        {!card && (
          <Box sx={{ width: 48, height: 48, borderRadius: 2, flexShrink: 0, display: "grid", placeItems: "center", bgcolor: "rgba(255,255,255,.16)" }}>
            <ConfirmationNumberRounded />
          </Box>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: { xs: 18, md: 21 }, lineHeight: 1.3, overflowWrap: "anywhere" }}>{e.title}</Typography>
          <Typography variant="body2" sx={{ opacity: 0.88, mt: 0.25, overflowWrap: "anywhere" }}>
            {[e.event?.date ? formatDateTime(e.event.date) : null, e.event?.venue].filter(Boolean).join(" · ") || "Your entry card is ready."}
          </Typography>
          {failed && (
            <Typography variant="caption" sx={{ display: "block", mt: 0.5, opacity: 0.9 }}>
              Opened the card page. Save or print it from there.
            </Typography>
          )}
        </Box>
      </Stack>
      <Button
        variant="contained"
        onClick={download}
        disabled={Boolean(card) && !ready}
        startIcon={<DownloadRounded />}
        sx={{ flexShrink: 0, alignSelf: { xs: "stretch", md: "center" }, bgcolor: "#fff", color: "primary.dark", fontWeight: 800, px: 2.5, "&:hover": { bgcolor: "rgba(255,255,255,.88)" } }}
      >
        Download card
      </Button>
    </Stack>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <Box sx={{ minWidth: 0, p: { xs: 2, md: 2.5 }, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>{children}</Box>;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", fontWeight: 700, lineHeight: 1.4, mb: 1 }}>
        {title}
      </Typography>
      <Stack spacing={0.9}>{children}</Stack>
    </Box>
  );
}

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(96px, 38%) minmax(0, 1fr)", columnGap: 1.5 }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
        {value || "—"}
      </Typography>
    </Box>
  );
}

function ChangePhoto({ mutate, sx }: { mutate: () => void; sx?: SxProps<Theme> }) {
  const [open, setOpen] = useState(false);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragging = useRef(false);
  const last = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setImgSrc(url);
    setOpen(true);
  }

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    function draw() {
      if (!img || !canvas || !ctx) return;
      const size = canvas.width; // square canvas
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#eee";
      ctx.fillRect(0, 0, size, size);

      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (!iw || !ih) return;

      // Fit image to cover canvas at scale
      const base = Math.max(size / iw, size / ih);
      const s = base * scale;
      const drawW = iw * s;
      const drawH = ih * s;
      const dx = (size - drawW) / 2 + offset.x;
      const dy = (size - drawH) / 2 + offset.y;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    }

    let raf: number;
    function loop() {
      draw();
      raf = requestAnimationFrame(loop);
    }
    loop();
    return () => cancelAnimationFrame(raf);
  }, [scale, offset, imgSrc]);

  function onMouseDown(ev: React.MouseEvent<HTMLCanvasElement>) {
    dragging.current = true;
    last.current = { x: ev.clientX, y: ev.clientY };
  }
  function onMouseMove(ev: React.MouseEvent<HTMLCanvasElement>) {
    if (!dragging.current) return;
    const dx = ev.clientX - last.current.x;
    const dy = ev.clientY - last.current.y;
    last.current = { x: ev.clientX, y: ev.clientY };
    setOffset(o => ({ x: o.x + dx, y: o.y + dy }));
  }
  function onMouseUp() {
    dragging.current = false;
  }
  function onLeave() {
    dragging.current = false;
  }

  async function onSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await new Promise<void>(resolve => setTimeout(() => resolve(), 0));
    canvas.toBlob(async blob => {
      if (!blob) return;
      const fd = new FormData();
      fd.append("photo", blob, "avatar.jpg");
      try {
        await apiPostForm<UploadResponse>("/api/profile/photo", fd);
      } catch (err) {
        window.alert(errorMessage(err, "Could not upload the photo"));
        return;
      }
      setOpen(false);
      setImgSrc(null);
      setScale(1);
      setOffset({ x: 0, y: 0 });
      mutate();
    }, "image/jpeg", 0.9);
  }

  return (
    <>
      <input id="pick-photo" type="file" accept="image/*" hidden onChange={onPick} />
      <Button size="small" variant="outlined" sx={sx} onClick={() => document.getElementById("pick-photo")?.click()}>
        Change photo
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Crop profile photo</DialogTitle>
        <DialogContent>
          {!imgSrc ? (
            <Alert severity="info">Select an image to crop.</Alert>
          ) : (
            <Box>
              <Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}>
                <canvas
                  ref={canvasRef}
                  width={300}
                  height={300}
                  style={{
                    width: "100%",
                    maxWidth: 300,
                    background: "#f3f3f3",
                    cursor: "grab",
                    borderRadius: 8,
                  }}
                  onMouseDown={onMouseDown}
                  onMouseMove={onMouseMove}
                  onMouseUp={onMouseUp}
                  onMouseLeave={onLeave}
                />
              </Box>
              {/* Hidden img used for drawing */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgSrc}
                ref={imgRef}
                style={{ display: "none" }}
                alt="to-crop"
                onLoad={() => {
                  // reset position when a new image loads
                  setScale(1);
                  setOffset({ x: 0, y: 0 });
                }}
              />

              <Box sx={{ px: 1, py: 1 }}>
                <Typography variant="body2" gutterBottom>
                  Zoom
                </Typography>
                <Slider
                  size="small"
                  value={scale}
                  min={1}
                  max={3}
                  step={0.01}
                  onChange={(_, v) => setScale(v as number)}
                />
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={onSave} variant="contained" disabled={!imgSrc}>
            Crop & Save
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
