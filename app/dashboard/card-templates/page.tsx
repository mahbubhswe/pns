"use client";

// Dashboard → Website → Card templates: the card designs (entry passes) that
// payment pages hand out after a payment.
import React from "react";
import useSWR from "swr";
import Link from "next/link";
import { Alert, Box, Button, Card, Stack, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import BadgeRounded from "@mui/icons-material/BadgeRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, Grid, PageHeader, Shimmer } from "@/components/dashboard/ui";
import CardCanvas from "@/components/card/CardCanvas";
import { apiGet, errorMessage } from "@/lib/api";
import { SAMPLE_CARD_DATA } from "@/lib/shared/card";
import type { CardTemplatesResponse } from "@/types/api";

export default function CardTemplatesPage() {
  const { data, error, isLoading } = useSWR<CardTemplatesResponse>("/api/admin/card-templates", apiGet);
  const templates = data?.templates ?? [];
  const create = (
    <Button component={Link} href="/dashboard/card-templates/new" variant="contained" startIcon={<AddRounded />}>
      New template
    </Button>
  );

  return (
    <PageGate title="Card templates" permission="paypages.manage">
      <PageHeader title="Card templates" subtitle="Design a card once, then choose it on any payment page. People who pay can download their card." actions={create} />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Could not load the card templates")}
        </Alert>
      )}
      {isLoading ? (
        <Grid min={300}>
          {[0, 1, 2].map(i => (
            <Card key={i} sx={{ p: 2 }}>
              <Shimmer height={170} />
              <Typography sx={{ mt: 1.5, fontSize: 16 }}>
                <Shimmer variant="text" width="55%" />
              </Typography>
            </Card>
          ))}
        </Grid>
      ) : templates.length === 0 ? (
        <Card>
          <EmptyState icon={<BadgeRounded />} title="No card templates yet" body="Upload your card design and place the payer's name, the QR code and the other details on it." action={create} />
        </Card>
      ) : (
        <Grid min={300}>
          {templates.map(t => (
            <Card
              key={t.id}
              component={Link}
              href={`/dashboard/card-templates/${t.id}`}
              sx={{ p: 2, display: "block", color: "inherit", textDecoration: "none", transition: "transform .2s ease, border-color .2s ease", "&:hover": { transform: "translateY(-2px)", borderColor: "primary.main" } }}
            >
              <Box sx={{ borderRadius: 2, overflow: "hidden", border: 1, borderColor: "divider" }}>
                <CardCanvas template={t} data={SAMPLE_CARD_DATA} qrText="https://example.org/card/sample" />
              </Box>
              <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={1} sx={{ mt: 1.5 }}>
                <Typography sx={{ fontWeight: 800, fontSize: 16 }} noWrap>
                  {t.name}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
                  {t.usedBy === 0 ? "Not used yet" : `On ${t.usedBy} page${t.usedBy === 1 ? "" : "s"}`}
                </Typography>
              </Stack>
            </Card>
          ))}
        </Grid>
      )}
    </PageGate>
  );
}
