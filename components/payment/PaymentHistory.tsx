"use client";

// A member's payments, newest first. Used on the member's own profile and on
// the dashboard's member page.
import React from "react";
import { Box, Button, Chip, Skeleton, Stack, Typography } from "@mui/material";
import { formatDate, money } from "@/lib/format";
import { PAYMENT_STATUS_LABELS } from "@/lib/shared/membership";
import type { MemberPaymentDto, MemberPaymentsResponse } from "@/types/api";

const COLOR = { PAID: "success", UNPAID: "warning", FAILED: "error" } as const;

export default function PaymentHistory({
  data,
  cards = true,
  onPay,
  paying,
}: {
  data?: MemberPaymentsResponse;
  cards?: boolean;
  /** Shows a Pay button on every line that is not paid yet. */
  onPay?: (payment: MemberPaymentDto) => void;
  /** Key of the line whose payment is being started. */
  paying?: string | null;
}) {
  if (!data) return <Skeleton variant="rounded" height={56} />;
  return (
    <Box>
      {data.payments.map((p, i) => (
        <Stack
          key={p.key}
          direction="row"
          spacing={2}
          alignItems="center"
          sx={{ py: 1.1, ...(i > 0 && { borderTop: 1, borderColor: "divider" }) }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 650 }}>
              {p.title}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", wordBreak: "break-word" }}>
              {[formatDate(p.date), p.detail, p.channel, p.tranId || p.ref].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
          {cards && p.cardUrl && (
            <Button size="small" variant="outlined" component="a" href={p.cardUrl} target="_blank" rel="noreferrer" sx={{ flexShrink: 0 }}>
              Card
            </Button>
          )}
          {onPay && p.status !== "PAID" && (
            <Button size="small" variant="contained" onClick={() => onPay(p)} disabled={paying === p.key} sx={{ flexShrink: 0 }}>
              Pay
            </Button>
          )}
          <Chip size="small" variant="outlined" color={COLOR[p.status]} label={PAYMENT_STATUS_LABELS[p.status]} />
          <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", minWidth: 84, textAlign: "right" }}>
            {money(p.amount, { decimals: false })}
          </Typography>
        </Stack>
      ))}
      {data.payments.length > 1 && (
        <Stack direction="row" justifyContent="space-between" sx={{ pt: 1.1, borderTop: 1, borderColor: "divider" }}>
          <Typography variant="body2" color="text.secondary">
            Total paid
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
            {money(data.totalPaid, { decimals: false })}
          </Typography>
        </Stack>
      )}
    </Box>
  );
}
