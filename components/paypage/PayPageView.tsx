"use client";

// Public payment page (/pay/<slug>): what it is for, what it costs, a short
// form, and a button that goes to the payment gateway. Built by an admin under
// Dashboard → Website → Payment pages.
import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import dayjs from "dayjs";
import { Alert, Box, Button, Card, CircularProgress, Container, Divider, IconButton, MenuItem, Radio, Stack, TextField, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import AddRounded from "@mui/icons-material/AddRounded";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import PublicShell, { type PublicChrome } from "@/components/PublicShell";
import { apiPost, errorMessage } from "@/lib/api";
import { PAY_PAGE_LIMITS } from "@/lib/shared/paypage";
import type { PublicPayPageDto, SubmitPayPageResponse } from "@/types/api";

const CLOSED: Record<string, string> = {
  closed: "This page is not taking payments right now.",
  deadline: "The last date for this has passed.",
  full: "All places are taken.",
  gateway: "Online payment is not available right now. Please check back soon.",
};
const bdt = (n: number) => n.toLocaleString("en-IN");

export default function PayPageView({ page, loggedIn, ...chrome }: PublicChrome & { page: PublicPayPageDto; loggedIn: boolean }) {
  const theme = useTheme();
  // Quantity per option (with quantities) or the single chosen option (without).
  const [qty, setQty] = useState<Record<string, number>>(() => (page.allowQuantity ? {} : { [page.options[0]?.id ?? ""]: 1 }));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const items = useMemo(() => page.options.filter(o => (qty[o.id] ?? 0) > 0).map(o => ({ optionId: o.id, qty: qty[o.id] })), [page.options, qty]);
  const total = page.options.reduce((n, o) => n + (qty[o.id] ?? 0) * o.amount, 0);
  const count = items.reduce((n, i) => n + i.qty, 0);
  const needsLogin = page.membersOnly && !loggedIn;
  const closed = page.closedReason ? CLOSED[page.closedReason] : "";
  const missing = page.fields.find(f => f.required && !(answers[f.id] ?? "").trim());
  const ready = !closed && !needsLogin && total > 0 && name.trim().length > 0 && phone.replace(/\D/g, "").length >= 10 && !missing;

  const step = (id: string, d: number) => setQty(q => ({ ...q, [id]: Math.max(0, Math.min(PAY_PAGE_LIMITS.maxQty, (q[id] ?? 0) + d)) }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<SubmitPayPageResponse>(`/api/pay/${page.slug}`, { name: name.trim(), phone: phone.trim(), email: email.trim(), items, answers });
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setError(errorMessage(err, "Could not start the payment. Please try again."));
      setBusy(false);
    }
  }

  return (
    <PublicShell {...chrome}>
      <Container maxWidth="lg">
        <Box sx={{ display: "grid", gap: { xs: 3, md: 4 }, gridTemplateColumns: { xs: "1fr", md: "1.1fr 1fr" }, alignItems: "start" }}>
          {/* What this is */}
          <Box>
            {page.coverImage && (
              <Box sx={{ position: "relative", aspectRatio: "16 / 9", borderRadius: "24px", overflow: "hidden", mb: 3, boxShadow: "0 12px 30px -16px rgba(20,20,43,.35)" }}>
                <Image src={page.coverImage} alt={page.title} fill unoptimized priority sizes="(min-width: 900px) 55vw, 100vw" style={{ objectFit: "cover" }} />
              </Box>
            )}
            <Typography variant="h3" sx={{ fontSize: { xs: 28, md: 40 } }}>
              {page.title}
            </Typography>
            {page.closesAt && (
              <Typography color="text.secondary" sx={{ mt: 1, fontWeight: 600 }}>
                Open until {dayjs(page.closesAt).format("D MMMM YYYY, h:mm A")}
              </Typography>
            )}
            {page.description && (
              <Typography sx={{ mt: 2, lineHeight: 1.75, whiteSpace: "pre-line", color: "text.secondary" }}>{page.description}</Typography>
            )}
          </Box>

          {/* Pay */}
          <Card component="form" onSubmit={onSubmit} noValidate sx={{ p: { xs: 2.5, md: 3.5 }, position: { md: "sticky" }, top: { md: 96 } }}>
            {closed && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {closed}
              </Alert>
            )}
            {needsLogin && (
              <Alert
                severity="info"
                icon={<LockRounded />}
                sx={{ mb: 2 }}
                action={
                  <Button component={Link} href="/auth/login" color="inherit" size="small">
                    Log in
                  </Button>
                }
              >
                This is for members only. Please log in first.
              </Alert>
            )}

            <Typography sx={{ fontWeight: 800, mb: 1 }}>{page.allowQuantity ? "How many?" : "Choose one"}</Typography>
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
                    {!page.allowQuantity && <Radio checked={on} size="small" sx={{ p: 0 }} inputProps={{ "aria-label": o.label }} />}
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

            <Divider sx={{ my: 2.5 }} />

            <Stack spacing={2}>
              <TextField label="Your name" value={name} onChange={e => setName(e.target.value)} required fullWidth autoComplete="name" />
              <TextField label="Phone number" type="tel" value={phone} onChange={e => setPhone(e.target.value)} required fullWidth autoComplete="tel" placeholder="01XXXXXXXXX" />
              <TextField label="Email (for your receipt)" type="email" value={email} onChange={e => setEmail(e.target.value)} fullWidth autoComplete="email" />
              {page.fields.map(f => {
                const set = (v: string) => setAnswers(a => ({ ...a, [f.id]: v }));
                const common = { label: f.label, value: answers[f.id] ?? "", required: f.required, fullWidth: true } as const;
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

            {error && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {error}
              </Alert>
            )}

            <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mt: 2.5 }}>
              <Typography color="text.secondary">
                Total{count > 1 ? ` (${count})` : ""}
              </Typography>
              <Typography sx={{ fontWeight: 900, fontSize: 30, letterSpacing: "-0.02em", color: "primary.main" }}>৳{bdt(total)}</Typography>
            </Stack>
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={!ready || busy}
              startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
              sx={{ mt: 1.5, py: 1.4, borderRadius: 999, fontWeight: 800 }}
            >
              {busy ? "Opening payment…" : total > 0 ? `Pay ৳${bdt(total)} online` : "Pay online"}
            </Button>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, textAlign: "center" }}>
              bKash, Nagad, Rocket or card — on the secure SSLCommerz page.
            </Typography>
          </Card>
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
