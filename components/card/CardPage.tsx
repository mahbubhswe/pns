"use client";

// The page a payer opens to see and save their card (linked from the result
// page, the receipt email, their profile, and the QR code on the card itself).
// Staff who scan the QR code while signed in also get the check-in panel.
import React, { useRef, useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { Alert, Avatar, Box, Button, Card, Container, Stack, Typography } from "@mui/material";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import PrintRounded from "@mui/icons-material/PrintRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import CardCanvas from "@/components/card/CardCanvas";
import { ApiClientError, apiDelete, apiGet, apiPost, errorMessage } from "@/lib/api";
import type { CardViewDto, CheckinResponse } from "@/types/api";

const noPrint = { "@media print": { display: "none" } } as const;

export default function CardPage({ card, siteName }: { card: CardViewDto; siteName: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/card/${card.token}`;

  function download() {
    const el = canvas.current;
    if (!el) return;
    try {
      el.toBlob(blob => {
        if (!blob) return setError("Could not save the card. Use Print instead, or take a screenshot.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${card.ref || "card"}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, "image/png");
    } catch {
      setError("Could not save the card. Use Print instead, or take a screenshot.");
    }
  }

  return (
    <Box sx={{ minHeight: "100vh", py: { xs: 3, md: 6 }, bgcolor: "background.default", "@media print": { py: 0, bgcolor: "#fff" } }}>
      <Container maxWidth="md">
        <CheckinPanel token={card.token} />
        <Stack spacing={0.5} sx={{ mb: 2.5, textAlign: "center", ...noPrint }}>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
            {siteName}
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 800, fontSize: { xs: 24, md: 32 } }}>
            {card.title}
          </Typography>
          <Typography color="text.secondary">Your card. Show it at the entrance, on your phone or printed.</Typography>
        </Stack>

        <Card sx={{ borderRadius: { xs: 3, md: 4 }, overflow: "hidden", boxShadow: "0 18px 50px rgba(18,36,29,.16)", "@media print": { boxShadow: "none", borderRadius: 0, border: 0 } }}>
          <CardCanvas template={card.template} data={card.data} qrText={link} canvasRef={canvas} onReady={() => setReady(true)} />
        </Card>

        {error && (
          <Alert severity="warning" sx={{ mt: 2, ...noPrint }}>
            {error}
          </Alert>
        )}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="center" sx={{ mt: 3, ...noPrint }}>
          <Button variant="contained" size="large" startIcon={<DownloadRounded />} onClick={download} disabled={!ready}>
            Download card
          </Button>
          <Button variant="outlined" size="large" startIcon={<PrintRounded />} onClick={() => window.print()} disabled={!ready}>
            Print
          </Button>
          <Button component={Link} href="/" size="large" color="inherit">
            Home
          </Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: "center", ...noPrint }}>
          Card number {card.ref}. Anyone who has this page can use the card, so don&apos;t share the link.
        </Typography>
      </Container>
    </Box>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** Only for signed-in staff who may check people in; everyone else sees nothing. */
function CheckinPanel({ token }: { token: string }) {
  const url = `/api/admin/checkin/${token}`;
  const { data, mutate } = useSWR<CheckinResponse | null>(
    url,
    async (u: string) => {
      try {
        return await apiGet<CheckinResponse>(u);
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) return null;
        throw err;
      }
    },
    { shouldRetryOnError: false, revalidateOnFocus: false }
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ sev: "success" | "warning" | "error"; text: string } | null>(null);
  if (!data) return null;
  const c = data.checkin;

  async function run(action: "in" | "undo") {
    setBusy(true);
    setNote(null);
    try {
      const res = action === "in" ? await apiPost<CheckinResponse>(url, {}) : await apiDelete<CheckinResponse>(url);
      await mutate(res, { revalidate: false });
      if (action === "undo") setNote({ sev: "success", text: "Check-in removed." });
      else if (res.already) setNote({ sev: "warning", text: "This card was already used. Do not let it in twice." });
      else setNote({ sev: "success", text: `Checked in: ${res.checkin.quantity} ${res.checkin.quantity === 1 ? "person" : "people"}.` });
    } catch (err) {
      setNote({ sev: "error", text: errorMessage(err, "Could not check this card in") });
    } finally {
      setBusy(false);
    }
  }

  const used = Boolean(c.checkedInAt);
  return (
    <Card sx={{ mb: 3, p: { xs: 2, md: 2.5 }, borderRadius: 3, border: 2, borderColor: !c.paid ? "error.main" : used ? "warning.main" : "success.main", ...noPrint }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
        {c.photo && <Avatar src={c.photo} alt="" variant="rounded" sx={{ width: 84, height: 84, flexShrink: 0 }} />}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase" }}>
            Gate check-in
          </Typography>
          <Typography sx={{ fontWeight: 800, fontSize: 20, lineHeight: 1.25 }}>{c.name}</Typography>
          <Typography color="text.secondary">
            {[c.items, `${c.quantity} ${c.quantity === 1 ? "person" : "people"}`, c.pnsId, c.phone].filter(Boolean).join(" · ")}
          </Typography>
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.75, color: !c.paid ? "error.main" : used ? "warning.dark" : "success.main", fontWeight: 700 }}>
            {c.paid && !used ? <CheckCircleRounded fontSize="small" /> : <WarningAmberRounded fontSize="small" />}
            <span>{!c.paid ? "Not paid. Do not let in." : used ? `Already checked in on ${when(c.checkedInAt as string)}${c.checkedInBy ? ` by ${c.checkedInBy}` : ""}` : "Paid. Not checked in yet."}</span>
          </Stack>
        </Box>
        {c.paid &&
          (used ? (
            <Button color="inherit" onClick={() => run("undo")} disabled={busy}>
              Undo check-in
            </Button>
          ) : (
            <Button variant="contained" color="success" size="large" onClick={() => run("in")} disabled={busy} sx={{ minWidth: 150, minHeight: 52 }}>
              {busy ? "Checking in…" : "Check in"}
            </Button>
          ))}
      </Stack>
      {note && (
        <Alert severity={note.sev} sx={{ mt: 1.5 }}>
          {note.text}
        </Alert>
      )}
    </Card>
  );
}
