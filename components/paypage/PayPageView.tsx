"use client";

// Payment page (/pay/<slug>): what it is for, a summary of what the logged-in
// member is paying, and a button that goes to the payment gateway. Built by an admin under
// Dashboard → Website → Payment pages.
import React, { useMemo, useState } from "react";
import { choosePayMethod } from "@/lib/payChoice";
import Image from "next/image";
import Link from "next/link";
import { Alert, Avatar, Box, Button, Card, CircularProgress, Container, Divider, IconButton, MenuItem, Radio, Stack, TextField, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import AddRounded from "@mui/icons-material/AddRounded";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import PublicShell, { type PublicChrome } from "@/components/PublicShell";
import { apiPost, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { PAY_PAGE_LIMITS } from "@/lib/shared/paypage";
import type { PayerDto, PublicPayPageDto, SubmitPayPageResponse } from "@/types/api";

const CLOSED: Record<string, string> = {
  closed: "This page is not taking payments right now.",
  deadline: "The last date for this has passed.",
  full: "All places are taken.",
  gateway: "Online payment is not available right now. Please check back soon.",
};
const bdt = (n: number) => n.toLocaleString("en-IN");

/** Entrance animations for the page; all of them stay still for visitors who turned motion off. */
const MOTION = {
  "@keyframes pay-up": { from: { opacity: 0, transform: "translateY(22px)" }, to: { opacity: 1, transform: "none" } },
  "@keyframes pay-zoom": { from: { transform: "scale(1.08)" }, to: { transform: "scale(1)" } },
  "@keyframes pay-pop": { "0%": { transform: "scale(1)" }, "45%": { transform: "scale(1.12)" }, "100%": { transform: "scale(1)" } },
  "@media (prefers-reduced-motion: reduce)": { "& *, &": { animation: "none !important" } },
} as const;

const Line = ({ label, value, strong = false }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean }) => (
  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2}>
    <Typography color={strong ? "text.primary" : "text.secondary"} sx={{ fontWeight: strong ? 800 : 500 }}>
      {label}
    </Typography>
    <Typography sx={{ fontWeight: strong ? 900 : 700, fontSize: strong ? 24 : undefined, color: strong ? "primary.main" : undefined, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</Typography>
  </Stack>
);

export default function PayPageView({ page, payer, ...chrome }: PublicChrome & { page: PublicPayPageDto; payer: PayerDto | null }) {
  const theme = useTheme();
  // Quantity per option (with quantities) or the single chosen option (without).
  const [qty, setQty] = useState<Record<string, number>>(() => (page.allowQuantity ? (page.options.length === 1 ? { [page.options[0].id]: 1 } : {}) : { [page.options[0]?.id ?? ""]: 1 }));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const chosen = page.options.filter(o => (qty[o.id] ?? 0) > 0);
  const items = useMemo(() => page.options.filter(o => (qty[o.id] ?? 0) > 0).map(o => ({ optionId: o.id, qty: qty[o.id] })), [page.options, qty]);
  const total = chosen.reduce((n, o) => n + qty[o.id] * o.amount, 0);
  const closed = page.closedReason ? CLOSED[page.closedReason] : "";
  const missing = page.fields.find(f => f.required && !(answers[f.id] ?? "").trim());
  const ready = Boolean(payer) && !payer?.blocked && !closed && total > 0 && !missing;

  const step = (id: string, d: number) => setQty(q => ({ ...q, [id]: Math.max(0, Math.min(PAY_PAGE_LIMITS.maxQty, (q[id] ?? 0) + d)) }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const how = await choosePayMethod(total);
      if (!how) return setBusy(false);
      const res = await apiPost<SubmitPayPageResponse>(`/api/pay/${page.slug}`, { items, answers, ...how });
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setError(errorMessage(err, "Could not start the payment. Please try again."));
      setBusy(false);
    }
  }

  return (
    <PublicShell {...chrome}>
      {/* Banner: the cover photo edge to edge, with the title on it (a plain band when there is no photo). */}
      <Box sx={{ position: "relative", mt: { xs: -5, md: -8 }, height: page.coverImage ? { xs: "clamp(190px, 30vh, 260px)", md: "clamp(230px, 36vh, 400px)" } : { xs: 170, md: 220 }, bgcolor: "#0B1A14", overflow: "hidden", ...MOTION }}>
        {page.coverImage && (
          <Box sx={{ position: "absolute", inset: 0, animation: "pay-zoom 9s ease-out both" }}>
            <Image src={page.coverImage} alt="" fill unoptimized priority sizes="100vw" style={{ objectFit: "cover" }} />
          </Box>
        )}
        <Box sx={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(8,20,16,0) 0%, rgba(8,20,16,.08) 62%, ${theme.palette.background.default} 100%)` }} />
        <Container maxWidth="sm" sx={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", pb: { xs: 11, md: 15 }, color: "#fff" }}>
          <Typography variant="h3" component="h1" sx={{ animation: "pay-up .7s cubic-bezier(.22,1,.36,1) .1s both", fontSize: { xs: 28, md: 44 }, textShadow: "0 1px 10px rgba(0,0,0,.45)" }}>
            {page.title}
          </Typography>
          {page.closesAt && <Typography sx={{ mt: 0.5, fontWeight: 600, animation: "pay-up .7s cubic-bezier(.22,1,.36,1) .2s both" }}>Open until {formatDateTime(page.closesAt)}</Typography>}
        </Container>
      </Box>

      <Container maxWidth="md">
        <Box sx={MOTION}>
          {/* Summary and pay */}
          <Card
            component="form"
            onSubmit={onSubmit}
            noValidate
            sx={{
              // One summary card. Its top fades into the banner photo behind it (blurred glass), and
              // the hairline edge fades in with it. "&&&" outranks the public card style.
              "&&&": {
                position: "relative",
                animation: "pay-up .8s cubic-bezier(.22,1,.36,1) .25s both",
                maxWidth: 560,
                mx: "auto",
                mt: { xs: -9, md: -13 },
                p: { xs: 2.25, md: 3 },
                borderRadius: "28px",
                border: 0,
                boxShadow: "none",
                "&:hover": { boxShadow: "none" },
                isolation: "isolate",
                // The public card style blurs the whole card (30px); here the blur is the fading layer below.
                backdropFilter: "none",
                WebkitBackdropFilter: "none",
                // Stays clear at the top and darkens slowly, so the photo is not smudged by a dark box.
                background: `linear-gradient(180deg, ${alpha(theme.palette.background.default, 0)} 0px, ${alpha(theme.palette.background.default, 0.12)} 60px, ${alpha(theme.palette.background.default, 0.5)} 140px, ${theme.palette.background.paper} 240px)`,
              },
              // The glass blur sits on its own layer and fades in from the top: no blurred edge
              // (it read as a heavy shadow on the photo).
              "&::after": {
                content: '""',
                position: "absolute",
                inset: 0,
                zIndex: -1,
                borderRadius: "inherit",
                pointerEvents: "none",
                backdropFilter: "blur(6px)",
                WebkitBackdropFilter: "blur(6px)",
                maskImage: "linear-gradient(180deg, transparent 0px, #000 150px)",
                WebkitMaskImage: "linear-gradient(180deg, transparent 0px, #000 150px)",
              },
              "&::before": {
                content: '""',
                position: "absolute",
                inset: 0,
                borderRadius: "inherit",
                border: "1px solid",
                borderColor: "divider",
                pointerEvents: "none",
                maskImage: "linear-gradient(180deg, transparent 40px, #000 230px)",
                WebkitMaskImage: "linear-gradient(180deg, transparent 40px, #000 230px)",
              },
            }}
          >
            {closed && (
              <Alert severity="warning" sx={{ mb: 2.5 }}>
                {closed}
              </Alert>
            )}

            {/* Not logged in: say why they must log in and what happens next. */}
            {!payer && !closed && (
              <Alert severity="info" icon={<LockRounded fontSize="inherit" />} sx={{ mb: 2.5 }}>
                This payment is for members. Please log in to pay.
                {chrome.registrationOpen && (
                  <>
                    {" "}Not a member?{" "}
                    <Box component={Link} href="/auth/register" sx={{ color: "inherit", fontWeight: 700 }}>
                      Apply
                    </Box>
                  </>
                )}
              </Alert>
            )}

            {/* Logged in but not an approved member yet: say why, and where to go. */}
            {payer?.blocked && !closed && (
              <Alert severity="warning" icon={<LockRounded fontSize="inherit" />} sx={{ mb: 2.5 }}>
                {payer.blocked}{" "}
                <Box component={Link} href="/profile" sx={{ color: "inherit", fontWeight: 700 }}>
                  My profile
                </Box>
              </Alert>
            )}

            {/* Who is paying: from the member's profile, nothing to type. */}
            {payer && (
              <>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Avatar sx={{ width: 44, height: 44, bgcolor: alpha(theme.palette.primary.main, 0.12), color: "primary.main", fontWeight: 800 }}>{payer.name.trim().charAt(0).toUpperCase()}</Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800, lineHeight: 1.25 }} noWrap>
                      {payer.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {[payer.pnsId, payer.phone].filter(Boolean).join(" · ")}
                    </Typography>
                  </Box>
                </Stack>
                <Divider sx={{ my: 2 }} />
              </>
            )}

            <Stack spacing={1}>
              {page.options.map(o => {
                const n = qty[o.id] ?? 0;
                const on = n > 0;
                return (
                  <Box
                    key={o.id}
                    onClick={page.allowQuantity ? undefined : () => setQty({ [o.id]: 1 })}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.5,
                      p: 1.5,
                      borderRadius: "16px",
                      border: "1px solid",
                      borderColor: on ? "primary.main" : "divider",
                      bgcolor: on ? alpha(theme.palette.primary.main, 0.06) : "transparent",
                      cursor: page.allowQuantity ? "default" : "pointer",
                      transition: "border-color .2s ease, background-color .2s ease",
                    }}
                  >
                    {!page.allowQuantity && page.options.length > 1 && <Radio checked={on} size="small" sx={{ p: 0 }} inputProps={{ "aria-label": o.label }} />}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700 }}>{o.label}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        ৳{bdt(o.amount)}
                      </Typography>
                    </Box>
                    {page.allowQuantity && (
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <IconButton size="small" aria-label={`Fewer ${o.label}`} onClick={() => step(o.id, -1)} disabled={n === 0} sx={{ border: 1, borderColor: "divider" }}>
                          <RemoveRounded fontSize="small" />
                        </IconButton>
                        <Typography sx={{ width: 28, textAlign: "center", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{n}</Typography>
                        <IconButton size="small" aria-label={`More ${o.label}`} onClick={() => step(o.id, 1)} sx={{ border: 1, borderColor: "divider" }}>
                          <AddRounded fontSize="small" />
                        </IconButton>
                      </Stack>
                    )}
                  </Box>
                );
              })}
            </Stack>
            {page.spotsLeft !== null && !closed && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {page.spotsLeft} place{page.spotsLeft === 1 ? "" : "s"} left
              </Typography>
            )}

            {payer && page.fields.length > 0 && (
              <Stack spacing={2} sx={{ mt: 2.5 }}>
                {page.fields.map(f => {
                  const set = (v: string) => setAnswers(a => ({ ...a, [f.id]: v }));
                  const common = { label: f.label, value: answers[f.id] ?? "", required: f.required, fullWidth: true, size: "small" } as const;
                  if (f.type === "select") {
                    return (
                      <TextField key={f.id} {...common} select onChange={e => set(e.target.value)}>
                        {!f.required && <MenuItem value="">—</MenuItem>}
                        {f.choices.map(c => (
                          <MenuItem key={c} value={c}>
                            {c}
                          </MenuItem>
                        ))}
                      </TextField>
                    );
                  }
                  return <TextField key={f.id} {...common} type={f.type === "number" ? "number" : f.type === "phone" ? "tel" : "text"} onChange={e => set(e.target.value)} />;
                })}
              </Stack>
            )}


            {/* The bill */}
            <Divider sx={{ my: 2 }} />
            <Stack spacing={0.75}>
              {chosen.map(o => (
                <Line key={o.id} label={qty[o.id] > 1 ? `${o.label} × ${qty[o.id]}` : o.label} value={`৳${bdt(qty[o.id] * o.amount)}`} />
              ))}
              {chosen.length > 0 && <Divider sx={{ my: "8px !important" }} />}
              <Line strong label="Total" value={<Box component="span" key={total} sx={{ display: "inline-block", animation: "pay-pop .35s ease-out" }}>৳{bdt(total)}</Box>} />
            </Stack>

            {error && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {error}
              </Alert>
            )}

            {payer ? (
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={!ready || busy}
                startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
                sx={{ mt: 2, py: 1.3, borderRadius: 999, fontWeight: 800 }}
              >
                {busy ? "Opening payment…" : total > 0 ? `Pay ৳${bdt(total)}` : "Pay"}
              </Button>
            ) : (
              <Button component={Link} href={`/auth/login?next=${encodeURIComponent(`/pay/${page.slug}`)}`} variant="contained" size="large" fullWidth startIcon={<LockRounded />} sx={{ mt: 2, py: 1.3, borderRadius: 999, fontWeight: 800 }}>
                Log in to pay
              </Button>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, textAlign: "center" }}>
              bKash, Nagad, Rocket or card
            </Typography>
          </Card>
          {page.description && <Typography sx={{ animation: "pay-up .8s cubic-bezier(.22,1,.36,1) .4s both", mt: 3, maxWidth: 560, mx: "auto", px: { xs: 0.5, md: 1 }, lineHeight: 1.8, whiteSpace: "pre-line", color: "text.secondary" }}>{page.description}</Typography>}
        </Box>
      </Container>
    </PublicShell>
  );
}

const RESULT = {
  success: { color: "#1F7A4F", title: "Payment received", text: "Thank you! Your payment is confirmed." },
  failed: { color: "#C0392B", title: "Payment not completed", text: "The payment didn't go through, and no money was taken. You can try again." },
  cancelled: { color: "#B7791F", title: "Payment cancelled", text: "No money was taken. You can pay whenever you're ready." },
} as const;

/** Where the gateway sends a payment-page payer back to (/pay/result). */
export function PayResultView({
  status,
  receipt,
  ...chrome
}: PublicChrome & { status: keyof typeof RESULT; receipt: { ref: string; title: string; slug: string; thankYou: string; amount: number; cardUrl?: string | null } | null }) {
  const v = RESULT[status];
  return (
    <PublicShell {...chrome}>
      <Container maxWidth="sm">
        <Card sx={{ p: { xs: 3, md: 5 }, textAlign: "center" }}>
          <Typography variant="h4" sx={{ fontWeight: 800, color: v.color }}>
            {v.title}
          </Typography>
          {receipt && (
            <Typography sx={{ mt: 1, fontWeight: 700 }}>
              {receipt.title}
              {status === "success" ? ` · ৳${bdt(receipt.amount)}` : ""}
            </Typography>
          )}
          <Typography color="text.secondary" sx={{ mt: 1.5, whiteSpace: "pre-line" }}>
            {status === "success" && receipt?.thankYou ? receipt.thankYou : v.text}
          </Typography>
          {receipt && (
            <Box sx={{ mt: 3 }}>
              <Typography variant="body2" color="text.secondary">
                Your reference number
              </Typography>
              <Typography sx={{ fontSize: 26, fontWeight: 900, letterSpacing: 1 }}>{receipt.ref}</Typography>
            </Box>
          )}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="center" sx={{ mt: 3 }}>
            {status !== "success" && receipt && (
              <Button component={Link} href={`/pay/${receipt.slug}`} variant="contained" size="large">
                Try again
              </Button>
            )}
            {status === "success" && receipt?.cardUrl && (
              <Button component={Link} href={receipt.cardUrl} variant="contained" size="large">
                Get your card
              </Button>
            )}
            <Button component={Link} href="/" variant={status === "success" && !receipt?.cardUrl ? "contained" : "outlined"} size="large">
              Home
            </Button>
          </Stack>
        </Card>
      </Container>
    </PublicShell>
  );
}
