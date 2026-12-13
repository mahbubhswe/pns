"use client";

// Dashboard → Website → Payment pages: pages the committee builds to collect
// money online (events, picnics, yearly dues, donations).
import React, { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { Alert, Box, Button, Card, Chip, CircularProgress, Stack, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { apiGet, errorMessage } from "@/lib/api";
import { money } from "@/lib/format";
import type { PayPagesResponse } from "@/types/api";

const STATES = {
  open: { label: "Open", color: "success" },
  off: { label: "Off", color: "default" },
  deadline: { label: "Closed (date passed)", color: "warning" },
  full: { label: "Full", color: "warning" },
} as const;

export default function PayPagesPage() {
  const { data, error, isLoading } = useSWR<PayPagesResponse>("/api/admin/pay-pages", apiGet);
  const all = data?.pages ?? [];
  const categories = Array.from(new Set(all.map(p => p.category).filter(Boolean))).sort();
  const [category, setCategory] = useState("");
  const pages = category ? all.filter(p => p.category === category) : all;
  const total = pages.reduce((n, p) => n + p.stats.paidAmount, 0);

  return (
    <PageGate title="Payment pages" permission="paypages.manage">
      <PageHeader
        eyebrow="Content"
        title="Payment pages"
        subtitle="Build a page to collect money online for an event, a picnic, yearly dues or a donation, then share its link (or put it on the home-page advertisement)."
        actions={
          <Button component={Link} href="/dashboard/pay-pages/new" variant="contained" startIcon={<AddRounded />}>
            New payment page
          </Button>
        }
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Could not load payment pages")}
        </Alert>
      )}
      {isLoading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : all.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PaymentsRounded />}
            title="No payment pages yet"
            body="Create one for your next event: set the price, add the questions you need, and share the link."
            action={
              <Button component={Link} href="/dashboard/pay-pages/new" variant="contained" startIcon={<AddRounded />}>
                New payment page
              </Button>
            }
          />
        </Card>
      ) : (
        <Stack spacing={1.5}>
          {categories.length > 0 && (
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <Chip label="All" color={category === "" ? "primary" : "default"} variant={category === "" ? "filled" : "outlined"} onClick={() => setCategory("")} />
              {categories.map(c => (
                <Chip key={c} label={c} color={category === c ? "primary" : "default"} variant={category === c ? "filled" : "outlined"} onClick={() => setCategory(c)} />
              ))}
              <Box sx={{ flex: 1 }} />
              <Typography variant="body2" color="text.secondary">
                {pages.length} page{pages.length === 1 ? "" : "s"}, {money(total, { decimals: false })} collected
              </Typography>
            </Stack>
          )}
          {pages.map(p => {
            const state = STATES[p.state];
            return (
              <Card key={p.id} sx={{ p: { xs: 2, md: 2.5 } }}>
                <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                      <Typography sx={{ fontWeight: 800, fontSize: 17 }}>{p.title}</Typography>
                      <Chip size="small" color={state.color} label={state.label} />
                      {p.membersOnly && <Chip size="small" variant="outlined" label="Members only" />}
                      {p.category && <Chip size="small" variant="outlined" label={p.category} />}
                      {p.cardTemplateId !== null && <Chip size="small" variant="outlined" label="Gives a card" />}
                    </Stack>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, wordBreak: "break-all" }}>
                      /pay/{p.slug}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={3}>
                    <Box>
                      <Typography variant="caption" color="text.secondary">
                        Collected
                      </Typography>
                      <Typography sx={{ fontWeight: 800 }}>{money(p.stats.paidAmount, { decimals: false })}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">
                        Paid
                      </Typography>
                      <Typography sx={{ fontWeight: 800 }}>
                        {p.stats.paidQuantity}
                        {p.maxQuantity !== null ? ` / ${p.maxQuantity}` : ""}
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Button component="a" href={`/pay/${p.slug}`} target="_blank" rel="noreferrer" size="small" endIcon={<OpenInNewRounded fontSize="small" />}>
                      View
                    </Button>
                    <Button component={Link} href={`/dashboard/pay-pages/${p.id}`} size="small" variant="outlined">
                      Edit, payments & report
                    </Button>
                  </Stack>
                </Stack>
              </Card>
            );
          })}
        </Stack>
      )}
    </PageGate>
  );
}
