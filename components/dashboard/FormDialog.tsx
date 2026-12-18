"use client";

// components/dashboard/FormDialog.tsx — the standard add/edit dialog of the
// dashboard: icon + title on top, a close button, the fields, and one row of
// buttons at the bottom (Cancel, then the main action). Full screen on phones.
import React from "react";
import { Box, Button, CircularProgress, Dialog, IconButton, Stack, Typography, useMediaQuery } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import CloseRounded from "@mui/icons-material/CloseRounded";

export default function FormDialog({
  title,
  subtitle,
  icon,
  onClose,
  onSubmit,
  submitLabel = "Save",
  busy,
  disabled,
  maxWidth = "sm",
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  maxWidth?: "xs" | "sm" | "md";
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth={maxWidth}
      fullScreen={phone}
      PaperProps={{
        component: "form",
        onSubmit: (e: React.FormEvent) => {
          e.preventDefault();
          if (!busy && !disabled) onSubmit();
        },
        sx: { borderRadius: phone ? 0 : "20px", backgroundImage: "none" },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ px: { xs: 2, sm: 3 }, pt: 2.5, pb: 2 }}>
        {icon && (
          <Box sx={{ width: 40, height: 40, borderRadius: "12px", display: "grid", placeItems: "center", flexShrink: 0, color: "primary.main", bgcolor: alpha(theme.palette.primary.main, 0.1) }}>
            {icon}
          </Box>
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 18, lineHeight: 1.3 }}>{title}</Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton aria-label="Close" onClick={onClose} disabled={busy} sx={{ alignSelf: "flex-start", mr: -1 }}>
          <CloseRounded />
        </IconButton>
      </Stack>

      <Box sx={{ px: { xs: 2, sm: 3 }, pb: 3, pt: 0.5, overflowY: "auto", flex: 1 }}>{children}</Box>

      <Stack
        direction="row"
        spacing={1}
        justifyContent="flex-end"
        sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: 1, borderColor: "divider", bgcolor: theme.palette.mode === "dark" ? "rgba(255,255,255,.02)" : "rgba(18,36,29,.02)" }}
      >
        <Button onClick={onClose} disabled={busy} color="inherit">
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={busy || disabled} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined} sx={{ minWidth: 110 }}>
          {busy ? "Saving…" : submitLabel}
        </Button>
      </Stack>
    </Dialog>
  );
}

/** Small caption above a group of fields inside a dialog. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", mb: 1 }}>
      {children}
    </Typography>
  );
}
