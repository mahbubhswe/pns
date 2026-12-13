"use client";

// /gate: choose the event this tablet is the gate for.
import React from "react";
import Link from "next/link";
import { Box, Card, Container, Stack, Typography } from "@mui/material";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import { formatDate } from "@/lib/format";
import type { GatePageDto } from "@/types/api";

export default function GatePicker({ pages }: { pages: GatePageDto[] }) {
  return (
    <Box sx={{ minHeight: "100vh", py: { xs: 4, md: 8 }, bgcolor: "background.default" }}>
      <Container maxWidth="sm">
        <Typography variant="h4" sx={{ fontWeight: 800 }}>
          Gate screen
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, mb: 3 }}>
          Choose the event. This device then scans cards at the entrance and lets people in by itself.
        </Typography>
        {pages.length === 0 ? (
          <Card sx={{ p: 3 }}>
            <Typography sx={{ fontWeight: 700 }}>No event gives out a card yet</Typography>
            <Typography color="text.secondary">Choose a card on a payment page first (Payment pages → Event and card).</Typography>
          </Card>
        ) : (
          <Stack spacing={1.5}>
            {pages.map(p => (
              <Card
                key={p.id}
                component={Link}
                href={`/gate/${p.id}`}
                sx={{ p: 2.5, display: "flex", alignItems: "center", gap: 2, color: "inherit", textDecoration: "none", transition: "border-color .15s ease", "&:hover": { borderColor: "primary.main" } }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 18 }}>{p.title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {[p.eventDate ? formatDate(p.eventDate, "long") : "", p.venue, `${p.arrivedPeople} of ${p.totalPeople} people in`].filter(Boolean).join(" · ")}
                  </Typography>
                </Box>
                <ChevronRightRounded color="action" />
              </Card>
            ))}
          </Stack>
        )}
      </Container>
    </Box>
  );
}
