"use client";

// Dashboard → Card templates → one template. Left: the card as people will
// get it (drag the details to place them). Right: what is on the card and how
// each detail looks.
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  Collapse,
  Divider,
  Slider,
  Snackbar,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import FormatAlignLeftRounded from "@mui/icons-material/FormatAlignLeftRounded";
import FormatAlignCenterRounded from "@mui/icons-material/FormatAlignCenterRounded";
import FormatAlignRightRounded from "@mui/icons-material/FormatAlignRightRounded";
import FormatBoldRounded from "@mui/icons-material/FormatBoldRounded";
import Swal from "sweetalert2";
import PageGate from "@/components/dashboard/PageGate";
import { PageHeader, Shimmer } from "@/components/dashboard/ui";
import ImageUploadButton from "@/components/dashboard/settings/ImageUploadButton";
import CardCanvas from "@/components/card/CardCanvas";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import {
  CARD_DEFAULT_SIZE,
  CARD_FIELD_KEYS,
  CARD_FIELD_LABELS,
  CARD_LIMITS,
  DEFAULT_CARD_FIELDS,
  SAMPLE_CARD_DATA,
  defaultCardField,
  type CardAlign,
  type CardField,
  type CardFieldKey,
} from "@/lib/shared/card";
import type { CardTemplateResponse } from "@/types/api";

type Form = { name: string; background: string; width: number; height: number; fields: CardField[] };

const EMPTY: Form = { name: "", background: "", ...CARD_DEFAULT_SIZE, fields: DEFAULT_CARD_FIELDS };

/** The image's own pixel size becomes the card's size (kept within sane limits). */
function imageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, CARD_LIMITS.maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.round(img.naturalWidth * scale);
      const height = Math.round(img.naturalHeight * scale);
      resolve(Math.min(width, height) >= CARD_LIMITS.minSide ? { width, height } : null);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export default function CardTemplateEditor() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const { data, error, isLoading, mutate } = useSWR<CardTemplateResponse>(isNew ? null : `/api/admin/card-templates/${id}`, apiGet);
  const [form, setForm] = useState<Form>(EMPTY);
  const [selected, setSelected] = useState<CardFieldKey | null>("name");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; msg: string; sev: "success" | "error" }>({ open: false, msg: "", sev: "success" });
  const template = data?.template;

  useEffect(() => {
    if (template) setForm({ name: template.name, background: template.background ?? "", width: template.width, height: template.height, fields: template.fields });
  }, [template]);

  const fail = (msg: string) => setToast({ open: true, msg, sev: "error" });
  const patch = (key: CardFieldKey, p: Partial<CardField>) => setForm(f => ({ ...f, fields: f.fields.map(x => (x.key === key ? { ...x, ...p } : x)) }));

  function toggle(key: CardFieldKey, on: boolean) {
    setForm(f => ({ ...f, fields: on ? [...f.fields, defaultCardField(key, Boolean(f.background))] : f.fields.filter(x => x.key !== key) }));
    setSelected(on ? key : null);
  }

  async function onBackground(url: string) {
    const size = await imageSize(url);
    if (!size) return fail(`That image is too small. Use one at least ${CARD_LIMITS.minSide} pixels on each side.`);
    setForm(f => ({ ...f, background: url, ...size }));
  }

  async function save() {
    setSaving(true);
    try {
      if (isNew) {
        const res = await apiPost<CardTemplateResponse>("/api/admin/card-templates", form);
        router.replace(`/dashboard/card-templates/${res.template.id}`);
      } else {
        await mutate(await apiPut<CardTemplateResponse>(`/api/admin/card-templates/${id}`, form), { revalidate: false });
      }
      setToast({ open: true, msg: "Card template saved", sev: "success" });
    } catch (err) {
      fail(errorMessage(err, "Could not save the template"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const ok = await Swal.fire({ title: "Delete this card template?", text: "This cannot be undone.", icon: "warning", showCancelButton: true, confirmButtonText: "Yes, delete", confirmButtonColor: "#D23B3B" });
    if (!ok.isConfirmed) return;
    try {
      await apiDelete(`/api/admin/card-templates/${id}`);
      router.push("/dashboard/card-templates");
    } catch (err) {
      fail(errorMessage(err, "Could not delete the template"));
    }
  }

  const title = isNew ? "New card template" : template?.name || "Card template";
  const shape = { background: form.background || null, width: form.width, height: form.height, fields: form.fields };

  return (
    <PageGate title={title} permission="paypages.manage">
      <PageHeader
        crumbs={[{ label: "Card templates", href: "/dashboard/card-templates" }, { label: title }]}
        title={title}
        actions={
          <Button variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving || isLoading}>
            {saving ? "Saving…" : isNew ? "Create template" : "Save"}
          </Button>
        }
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Could not load this template")}
        </Alert>
      )}

      <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.35fr) minmax(340px, 1fr)" }, alignItems: "start" }}>
        {/* The card */}
        <Box sx={{ position: { lg: "sticky" }, top: { lg: 88 } }}>
          <Card sx={{ p: { xs: 1.5, md: 2 } }}>
            {isLoading ? (
              <Shimmer height={{ xs: 200, md: 380 }} />
            ) : (
              <Box sx={{ borderRadius: 2, overflow: "hidden", border: 1, borderColor: "divider" }}>
                <CardCanvas
                  template={shape}
                  data={SAMPLE_CARD_DATA}
                  qrText="https://example.org/card/sample"
                  edit={{ selected, onSelect: setSelected, onMove: (key, x, y) => patch(key, { x, y }) }}
                />
              </Box>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Drag a detail to move it. Arrow keys move it a little; hold Shift for bigger steps. The words shown are placeholders; each card gets the payer&apos;s own details.
            </Typography>
          </Card>
        </Box>

        {/* What is on it */}
        <Card>
          <Stack spacing={2} sx={{ p: { xs: 2, md: 2.5 } }}>
            <TextField label="Template name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required fullWidth placeholder="Picnic entry card" />
            <Box>
              <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Card design</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {form.background
                  ? `Your image, ${form.width} × ${form.height} pixels.`
                  : "Upload your finished card design (PNG or JPEG) with empty space for the details. Without one, a plain green card is used."}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center">
                <ImageUploadButton onUploaded={onBackground} onError={fail} />
                {form.background && (
                  <Button size="small" color="inherit" onClick={() => setForm(f => ({ ...f, background: "", ...CARD_DEFAULT_SIZE }))}>
                    Remove image
                  </Button>
                )}
              </Stack>
            </Box>
          </Stack>
          <Divider />
          <Typography sx={{ fontWeight: 700, px: { xs: 2, md: 2.5 }, pt: 2 }}>Details on the card</Typography>
          <Box sx={{ pb: 1 }}>
            {CARD_FIELD_KEYS.map(key => {
              const f = form.fields.find(x => x.key === key);
              const open = Boolean(f) && selected === key;
              return (
                <Box key={key} sx={{ px: { xs: 1, md: 1.5 } }}>
                  <Stack
                    direction="row"
                    alignItems="center"
                    onClick={() => f && setSelected(open ? null : key)}
                    sx={{ px: 1, py: 0.25, borderRadius: 2, cursor: f ? "pointer" : "default", bgcolor: open ? "action.selected" : "transparent", "&:hover": f ? { bgcolor: open ? "action.selected" : "action.hover" } : undefined }}
                  >
                    <Typography sx={{ flex: 1, fontWeight: f ? 650 : 500, color: f ? "text.primary" : "text.secondary" }}>{CARD_FIELD_LABELS[key]}</Typography>
                    <Switch checked={Boolean(f)} onClick={e => e.stopPropagation()} onChange={e => toggle(key, e.target.checked)} inputProps={{ "aria-label": `Show ${CARD_FIELD_LABELS[key]} on the card` }} />
                  </Stack>
                  <Collapse in={open} unmountOnExit>
                    {f && (
                      <Stack spacing={1.5} sx={{ px: 1, pt: 1.5, pb: 2 }}>
                        <Box>
                          <Typography variant="caption" color="text.secondary">
                            {key === "qr" ? "Size of the QR code" : "Text size"}
                          </Typography>
                          <Slider
                            size="small"
                            value={f.size}
                            min={key === "qr" ? 12 : 2}
                            max={key === "qr" ? 70 : 16}
                            step={key === "qr" ? 1 : 0.2}
                            onChange={(_, v) => patch(key, { size: v as number })}
                            aria-label={key === "qr" ? "Size of the QR code" : "Text size"}
                          />
                        </Box>
                        {key !== "qr" && (
                          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
                            <ToggleButtonGroup size="small" exclusive value={f.align} onChange={(_, v: CardAlign | null) => v && patch(key, { align: v })} aria-label="Text alignment">
                              <ToggleButton value="left" aria-label="Align left">
                                <FormatAlignLeftRounded fontSize="small" />
                              </ToggleButton>
                              <ToggleButton value="center" aria-label="Centre">
                                <FormatAlignCenterRounded fontSize="small" />
                              </ToggleButton>
                              <ToggleButton value="right" aria-label="Align right">
                                <FormatAlignRightRounded fontSize="small" />
                              </ToggleButton>
                            </ToggleButtonGroup>
                            <ToggleButton size="small" value="bold" selected={f.bold} onChange={() => patch(key, { bold: !f.bold })} aria-label="Bold">
                              <FormatBoldRounded fontSize="small" />
                            </ToggleButton>
                            <Stack direction="row" spacing={1} alignItems="center" component="label">
                              <Box
                                component="input"
                                type="color"
                                value={f.color}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch(key, { color: e.target.value })}
                                aria-label="Text colour"
                                sx={{ width: 38, height: 34, p: 0, border: 1, borderColor: "divider", borderRadius: 1.5, bgcolor: "transparent", cursor: "pointer" }}
                              />
                              <Typography variant="body2" color="text.secondary">
                                Colour
                              </Typography>
                            </Stack>
                          </Stack>
                        )}
                      </Stack>
                    )}
                  </Collapse>
                </Box>
              );
            })}
          </Box>
          {!isNew && (
            <>
              <Divider />
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 2 }}>
                <Typography variant="body2" color="text.secondary">
                  {template ? (template.usedBy === 0 ? "Not used on any payment page yet." : `Used on ${template.usedBy} payment page${template.usedBy === 1 ? "" : "s"}. Changes show on cards already given out.`) : " "}
                </Typography>
                <Button color="error" size="small" startIcon={<DeleteOutlineRounded />} onClick={remove}>
                  Delete
                </Button>
              </Stack>
            </>
          )}
        </Card>
      </Box>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast(t => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity={toast.sev} variant="filled" onClose={() => setToast(t => ({ ...t, open: false }))}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </PageGate>
  );
}
