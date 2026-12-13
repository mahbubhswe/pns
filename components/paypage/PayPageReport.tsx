"use client";

// Dashboard → Payment pages → one page → Report: who registered, for what,
// when, what they answered, and who has arrived. Worked out from the page's
// paid payments; prints cleanly from the browser.
import React, { useMemo } from "react";
import { Box, Button, Card, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import PrintRounded from "@mui/icons-material/PrintRounded";
import { SingleBarChart } from "@/components/dashboard/charts";
import { formatDate, money } from "@/lib/format";
import type { PagePaymentDto, PayPageDto } from "@/types/api";

type Row = { label: string; count: number; amount?: number };

const dayKey = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export default function PayPageReport({ page, payments }: { page: PayPageDto; payments: PagePaymentDto[] }) {
  const r = useMemo(() => {
    const paid = payments.filter(p => p.status === "PAID");
    const people = paid.reduce((n, p) => n + p.quantity, 0);
    const collected = paid.reduce((n, p) => n + p.amount, 0);
    const arrived = paid.filter(p => p.checkedInAt);

    const options = new Map<string, Row>();
    for (const p of paid)
      for (const i of p.items) {
        const row = options.get(i.label) ?? { label: i.label, count: 0, amount: 0 };
        row.count += i.qty;
        row.amount = (row.amount ?? 0) + i.qty * i.amount;
        options.set(i.label, row);
      }

    const days = new Map<string, number>();
    for (const p of paid) {
      const k = dayKey(p.paidAt ?? p.createdAt);
      days.set(k, (days.get(k) ?? 0) + p.quantity);
    }
    const daily = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ label: formatDate(k).replace(/,? \d{4}$/, ""), value: v }));

    // Questions worth counting: dropdowns, and anything with only a few different answers.
    const answers = page.fields
      .map(f => {
        const counts = new Map<string, number>();
        for (const p of paid) {
          const v = p.answers.find(a => a.label === f.label)?.value;
          if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
        }
        const rows = [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
        return { label: f.label, rows, show: rows.length > 0 && (f.type === "select" || rows.length <= 8) };
      })
      .filter(a => a.show);

    return {
      paid,
      people,
      collected,
      members: paid.filter(p => p.memberId).length,
      arrivedPeople: arrived.reduce((n, p) => n + p.quantity, 0),
      arrivedCards: arrived.length,
      notPaid: payments.length - paid.length,
      options: [...options.values()].sort((a, b) => b.count - a.count),
      daily,
      answers,
    };
  }, [page, payments]);

  if (r.paid.length === 0) {
    return (
      <Card sx={{ p: 4, textAlign: "center" }}>
        <Typography sx={{ fontWeight: 800 }}>Nothing to report yet</Typography>
        <Typography color="text.secondary">The report fills in as soon as someone pays.</Typography>
      </Card>
    );
  }

  const facts = [
    { label: "Registrations", value: String(r.paid.length), note: `${r.members} by members, ${r.paid.length - r.members} by guests` },
    { label: "People", value: `${r.people}${page.maxQuantity !== null ? ` / ${page.maxQuantity}` : ""}`, note: page.maxQuantity !== null ? `${Math.max(0, page.maxQuantity - r.people)} places left` : "No limit set" },
    { label: "Collected", value: money(r.collected, { decimals: false }), note: r.notPaid > 0 ? `${r.notPaid} started but did not pay` : "Everyone who started has paid" },
    { label: "Arrived", value: `${r.arrivedPeople} / ${r.people}`, note: r.arrivedCards === 0 ? "No card checked in yet" : `${r.arrivedCards} of ${r.paid.length} cards checked in` },
  ];

  return (
    <Card sx={{ p: { xs: 2, md: 3.5 }, "@media print": { border: 0, boxShadow: "none", p: 0 } }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2} sx={{ mb: 2.5 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800 }}>
            {page.title}
          </Typography>
          <Typography color="text.secondary">
            {[page.category, page.eventDate ? formatDate(page.eventDate, "long") : "", page.venue].filter(Boolean).join(" · ") || "Registration report"}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            As of {formatDate(new Date(), "long")}
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<PrintRounded />} onClick={() => window.print()} sx={{ flexShrink: 0, "@media print": { display: "none" } }}>
          Print report
        </Button>
      </Stack>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, border: 1, borderColor: "divider", borderRadius: 3, overflow: "hidden", mb: 3 }}>
        {facts.map((f, i) => (
          <Box key={f.label} sx={{ p: 2, borderLeft: { md: i ? 1 : 0 }, borderColor: { md: "divider" }, borderTop: { xs: i > 1 ? 1 : 0, md: 0 } }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              {f.label}
            </Typography>
            <Typography sx={{ fontWeight: 800, fontSize: { xs: 20, md: 24 }, lineHeight: 1.25, fontVariantNumeric: "tabular-nums" }}>{f.value}</Typography>
            <Typography variant="caption" color="text.secondary">
              {f.note}
            </Typography>
          </Box>
        ))}
      </Box>

      <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, alignItems: "start", "@media print": { display: "block" } }}>
        <Breakdown title="By what was paid for" head="Option" rows={r.options} total={r.people} money />
        <Box sx={{ "@media print": { display: "none" } }}>
          <Typography sx={{ fontWeight: 800, mb: 1 }}>People registered per day</Typography>
          <SingleBarChart label="People" data={r.daily} height={220} />
        </Box>
        {r.answers.map(a => (
          <Breakdown key={a.label} title={a.label} head="Answer" rows={a.rows} total={a.rows.reduce((n, x) => n + x.count, 0)} />
        ))}
      </Box>
    </Card>
  );
}

function Breakdown({ title, head, rows, total, money: showMoney }: { title: string; head: string; rows: Row[]; total: number; money?: boolean }) {
  return (
    <Box sx={{ breakInside: "avoid", "@media print": { mb: 3 } }}>
      <Typography sx={{ fontWeight: 800, mb: 0.5 }}>{title}</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{head}</TableCell>
            <TableCell align="right">Number</TableCell>
            <TableCell align="right">Share</TableCell>
            {showMoney && <TableCell align="right">Amount</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => {
            const share = total ? (row.count / total) * 100 : 0;
            return (
              <TableRow key={row.label}>
                <TableCell sx={{ fontWeight: 650 }}>
                  {row.label}
                  <Box sx={{ mt: 0.5, height: 4, borderRadius: 99, bgcolor: "action.hover", "@media print": { display: "none" } }}>
                    <Box sx={{ height: "100%", width: `${share}%`, borderRadius: 99, bgcolor: "primary.main" }} />
                  </Box>
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                  {row.count}
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", color: "text.secondary" }}>
                  {Math.round(share)}%
                </TableCell>
                {showMoney && (
                  <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>
                    {money(row.amount ?? 0, { decimals: false })}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell sx={{ fontWeight: 800, borderBottom: 0 }}>Total</TableCell>
            <TableCell align="right" sx={{ fontWeight: 800, borderBottom: 0, fontVariantNumeric: "tabular-nums" }}>
              {total}
            </TableCell>
            <TableCell sx={{ borderBottom: 0 }} />
            {showMoney && (
              <TableCell align="right" sx={{ fontWeight: 800, borderBottom: 0, fontVariantNumeric: "tabular-nums" }}>
                {money(rows.reduce((n, x) => n + (x.amount ?? 0), 0), { decimals: false })}
              </TableCell>
            )}
          </TableRow>
        </TableBody>
      </Table>
    </Box>
  );
}
