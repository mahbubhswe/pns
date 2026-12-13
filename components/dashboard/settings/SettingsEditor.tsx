"use client";

import React, { useEffect, useState } from "react";
import useSWR from "swr";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import Link from "next/link";
import ListEditor from "@/components/dashboard/settings/ListEditor";
import PageGate from "@/components/dashboard/PageGate";
import { PageHeader } from "@/components/dashboard/ui";
import { cutoutFile } from "./cutoutFile";
import HeroPreview from "./HeroPreview";
import ImageUploadButton from "@/components/dashboard/settings/ImageUploadButton";
import GatewaySettingsCard from "@/components/dashboard/settings/GatewaySettingsCard";
import MailSettingsCard from "@/components/dashboard/settings/MailSettingsCard";
import { apiGet, apiPatch, errorMessage } from "@/lib/api";
import {
  DEFAULT_SITE_SETTINGS,
  HERO_AD_EFFECTS,
  HOME_PLACEHOLDERS,
  type FaqItem,
  type GalleryItem,
  type HeroSlide,
  type HeroAdEffect,
  type HeroStyle,
  type HomeBlock,
  type SiteSettings,
  type StatItem,
  type TitledItem,
} from "@/lib/shared/settings";
import type { PayPagesResponse, SettingsResponse, SettingsUpdatedResponse } from "@/types/api";

type Toast = { open: boolean; msg: string; sev: "success" | "error" };

const TABS = ["Organisation", "Payment", "Registration", "Email"] as const;

/** "site": organisation, payment, registration (tabs). "landing": everything on the public home & join pages. */
export type SettingsMode = "site" | "landing";

type LandingSection = { key: string; label: string; /** The switch that shows or hides it; none = always shown. */ block?: HomeBlock | "ad"; body: React.ReactNode };

const placeholderHelp = `Placeholders you can use: ${HOME_PLACEHOLDERS.join(" ")}. Wrap words in *asterisks* to highlight them; start a new line for a second paragraph (for example the Bangla line).`;

export default function SettingsEditor({ mode }: { mode: SettingsMode }) {
  const landing = mode === "landing";
  const { data, error, isLoading, mutate } = useSWR<SettingsResponse>("/api/admin/settings", apiGet);
  const [form, setForm] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [tab, setTab] = useState(0);
  const [section, setSection] = useState("hero");
  const [saving, setSaving] = useState(false);
  // Payment pages offered as the advertisement's link (empty for staff who cannot see them).
  const { data: payPages } = useSWR<PayPagesResponse>(landing ? "/api/admin/pay-pages" : null, apiGet, { shouldRetryOnError: false });
  const payLinks = (payPages?.pages ?? []).map(x => ({ title: x.title, link: `/pay/${x.slug}` }));
  const [toast, setToast] = useState<Toast>({ open: false, msg: "", sev: "success" });

  // A link can open a tab directly, e.g. /dashboard/settings?tab=payment.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab")?.toLowerCase();
    const i = TABS.findIndex(label => label.toLowerCase() === wanted);
    if (i >= 0) setTab(i);
  }, []);

  // Load server values into the form once they arrive.
  useEffect(() => {
    if (data?.settings) setForm(data.settings);
  }, [data]);

  const update =
    <S extends keyof SiteSettings, K extends keyof SiteSettings[S]>(section: S, key: K) =>
    (value: SiteSettings[S][K]) =>
      setForm(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));

  const text =
    <S extends keyof SiteSettings, K extends keyof SiteSettings[S]>(section: S, key: K) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      update(section, key)(e.target.value as SiteSettings[S][K]);

  const number =
    <S extends keyof SiteSettings, K extends keyof SiteSettings[S]>(section: S, key: K) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      update(section, key)(Number(e.target.value || 0) as SiteSettings[S][K]);

  const showError = (msg: string) => setToast({ open: true, msg, sev: "error" });

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      // Only send this screen's sections, so editing one screen never overwrites the other.
      const body = landing ? { home: form.home } : { site: form.site, payment: form.payment, registration: form.registration };
      const res = await apiPatch<SettingsUpdatedResponse>("/api/admin/settings", body);
      await mutate({ settings: res.settings }, { revalidate: false });
      setToast({ open: true, msg: "Settings saved", sev: "success" });
    } catch (err) {
      showError(errorMessage(err, "Failed to save settings"));
    } finally {
      setSaving(false);
    }
  }

  const landingSections: LandingSection[] = [
    {
      key: "hero",
      label: "Hero",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField
                      label="Headline"
                      value={form.home.heroTitle}
                      onChange={text("home", "heroTitle")}
                      required
                      fullWidth
                    />
                    <TextField label="Sub-headline" value={form.home.heroSubtitle} onChange={text("home", "heroSubtitle")} fullWidth multiline minRows={2} />
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                      <TextField label="Main button" value={form.home.heroPrimaryLabel} onChange={text("home", "heroPrimaryLabel")} fullWidth />
                      <TextField label="Second button" value={form.home.heroSecondaryLabel} onChange={text("home", "heroSecondaryLabel")} fullWidth />
                    </Stack>
                    <TextField
                      select
                      label="Hero background"
                      value={form.home.heroStyle}
                      onChange={e => update("home", "heroStyle")(e.target.value as HeroStyle)}
                      fullWidth
                    >
                      <MenuItem value="scenes">Animated neighbourhood scenes</MenuItem>
                      <MenuItem value="photos">Photo slides</MenuItem>
                    </TextField>
                    {/* Slides are only used by the photo hero; they are kept (hidden) while scenes are chosen. */}
                    {form.home.heroStyle === "photos" && (
                    <ListEditor<HeroSlide>
                      title="Background slides"
                      items={form.home.slides}
                      onChange={update("home", "slides")}
                      empty={{ src: "", alt: "" }}
                      addLabel="Add slide"
                      max={10}
                      fields={[
                        {
                          key: "src",
                          label: "Image URL",
                          adornment: (_item, set) => <ImageUploadButton onUploaded={set} onError={showError} />,
                        },
                        { key: "alt", label: "Description (alt text)" },
                      ]}
                    />
                    )}
                  </Stack>
        </>
      ),
    },
    {
      key: "ad",
      label: "Advertisement",
      block: "ad",
      body: (
        <>
                <Stack spacing={2.5}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <ImageUploadButton onUploaded={url => setForm(prev => ({ ...prev, home: { ...prev.home, heroAdImage: url, heroAdOn: true } }))} onError={showError} prepare={cutoutFile} />
                    {form.home.heroAdImage && (
                      <Button size="small" color="error" onClick={() => update("home", "heroAdImage")("")}>
                        Remove
                      </Button>
                    )}
                  </Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField select label="Effect" value={form.home.heroAdEffect} onChange={e => update("home", "heroAdEffect")(e.target.value as HeroAdEffect)} fullWidth>
                      {HERO_AD_EFFECTS.map(o => (
                        <MenuItem key={o.value} value={o.value}>
                          {o.label}
                        </MenuItem>
                      ))}
                    </TextField>
                    {/* Pick a payment page from the list, or type any other link (/news/12, https://…). */}
                    <Autocomplete
                      freeSolo
                      fullWidth
                      options={payLinks}
                      getOptionLabel={o => (typeof o === "string" ? o : o.link)}
                      renderOption={(props, o) => (
                        <li {...props} key={o.link}>
                          <Box>
                            <Typography sx={{ fontWeight: 700 }}>{o.title}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {o.link}
                            </Typography>
                          </Box>
                        </li>
                      )}
                      inputValue={form.home.heroAdLink}
                      onInputChange={(_, value) => update("home", "heroAdLink")(value)}
                      renderInput={params => <TextField {...params} label="Link when clicked" placeholder="Choose a payment page" helperText={payLinks.find(x => x.link === form.home.heroAdLink)?.title} />}
                    />
                  </Stack>
                  <TextField label="Description" value={form.home.heroAdAlt} onChange={text("home", "heroAdAlt")} fullWidth placeholder="Milonmela 2027, 6 February at Purbachal Club" />
                </Stack>
        </>
      ),
    },
    {
      key: "stats",
      label: "Figures",
      block: "stats",
      body: (
        <>
                  <ListEditor<StatItem>
                    title="Figures"
                    items={form.home.stats}
                    onChange={update("home", "stats")}
                    empty={{ value: "", label: "", note: "" }}
                    addLabel="Add figure"
                    max={6}
                    fields={[
                      { key: "value", label: "Figure" },
                      { key: "label", label: "Label" },
                      { key: "note", label: "Small print" },
                    ]}
                  />
        </>
      ),
    },
    {
      key: "about",
      label: "About",
      block: "about",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Section title" value={form.home.aboutTitle} onChange={text("home", "aboutTitle")} fullWidth />
                    <TextField
                      label="Photo (optional)"
                      value={form.home.aboutImage}
                      onChange={text("home", "aboutImage")}
                      fullWidth
                      InputProps={{ endAdornment: <ImageUploadButton onUploaded={update("home", "aboutImage")} onError={showError} /> }}
                    />
                    <ListEditor<TitledItem>
                      title="Highlights"
                      items={form.home.aboutPoints}
                      onChange={update("home", "aboutPoints")}
                      empty={{ title: "", body: "" }}
                      addLabel="Add highlight"
                      max={20}
                      fields={[
                        { key: "title", label: "Title" },
                        { key: "body", label: "Text", multiline: true },
                      ]}
                    />
                  </Stack>
        </>
      ),
    },
    {
      key: "why",
      label: "Why join",
      block: "why",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Section title" value={form.home.benefitsTitle} onChange={text("home", "benefitsTitle")} fullWidth />
                    <ListEditor<TitledItem>
                      title="Benefits"
                      items={form.home.benefits}
                      onChange={update("home", "benefits")}
                      empty={{ title: "", body: "" }}
                      addLabel="Add benefit"
                      max={20}
                      fields={[
                        { key: "title", label: "Title" },
                        { key: "body", label: "Text", multiline: true },
                      ]}
                    />
                  </Stack>
        </>
      ),
    },
    {
      key: "gallery",
      label: "Gallery",
      block: "gallery",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Section title" value={form.home.galleryTitle} onChange={text("home", "galleryTitle")} fullWidth />
                    <ListEditor<GalleryItem>
                      title="Photos"
                      items={form.home.gallery}
                      onChange={update("home", "gallery")}
                      empty={{ src: "", caption: "" }}
                      addLabel="Add photo"
                      max={30}
                      fields={[
                        {
                          key: "src",
                          label: "Photo",
                          adornment: (_item, set) => <ImageUploadButton onUploaded={set} onError={showError} />,
                        },
                        { key: "caption", label: "Caption (optional)" },
                      ]}
                    />
                  </Stack>
        </>
      ),
    },
    {
      key: "join",
      label: "How to join",
      block: "join",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Section title" value={form.home.stepsTitle} onChange={text("home", "stepsTitle")} fullWidth />
                    <ListEditor<TitledItem>
                      title="Steps"
                      items={form.home.steps}
                      onChange={update("home", "steps")}
                      empty={{ title: "", body: "" }}
                      addLabel="Add step"
                      max={20}
                      fields={[
                        { key: "title", label: "Title" },
                        { key: "body", label: "Text", multiline: true },
                      ]}
                    />
                  </Stack>
        </>
      ),
    },
    {
      key: "fees",
      label: "Fees",
      block: "fees",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Title" value={form.home.feesTitle} onChange={text("home", "feesTitle")} fullWidth />
                  </Stack>
        </>
      ),
    },
    {
      key: "committee",
      label: "Committee",
      block: "committee",
      body: (
        <>
                  <TextField label="Section title" value={form.home.committeeTitle} onChange={text("home", "committeeTitle")} fullWidth />
        </>
      ),
    },
    {
      key: "news",
      label: "Latest news",
      block: "news",
      body: (
        <>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField label="Title" value={form.home.newsTitle} onChange={text("home", "newsTitle")} fullWidth />
                  </Stack>
        </>
      ),
    },
    {
      key: "faq",
      label: "FAQ",
      block: "faq",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Section title" value={form.home.faqTitle} onChange={text("home", "faqTitle")} fullWidth />
                    <ListEditor<FaqItem>
                      title="Questions"
                      items={form.home.faqs}
                      onChange={update("home", "faqs")}
                      empty={{ question: "", answer: "" }}
                      addLabel="Add question"
                      max={50}
                      fields={[
                        { key: "question", label: "Question" },
                        { key: "answer", label: "Answer", multiline: true },
                      ]}
                    />
                  </Stack>
        </>
      ),
    },
    {
      key: "cta",
      label: "Final call to action",
      block: "cta",
      body: (
        <>
                  <Stack spacing={2}>
                    <TextField label="Title" value={form.home.ctaTitle} onChange={text("home", "ctaTitle")} fullWidth />
                    <TextField label="Text" value={form.home.ctaBody} onChange={text("home", "ctaBody")} fullWidth multiline minRows={2} />
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                      <TextField label="Main button" value={form.home.ctaPrimaryLabel} onChange={text("home", "ctaPrimaryLabel")} fullWidth />
                      <TextField label="Second button" value={form.home.ctaSecondaryLabel} onChange={text("home", "ctaSecondaryLabel")} fullWidth />
                    </Stack>
                  </Stack>
        </>
      ),
    },
  ];
  const current = landingSections.find(x => x.key === section) ?? landingSections[0];
  const isOn = (b: LandingSection["block"]) => (b === undefined ? true : b === "ad" ? form.home.heroAdOn : form.home.show[b]);
  const setOn = (b: NonNullable<LandingSection["block"]>, on: boolean) => (b === "ad" ? update("home", "heroAdOn")(on) : update("home", "show")({ ...form.home.show, [b]: on }));

  return (
    <PageGate title={landing ? "Landing page" : "Site settings"} permission="settings.manage">
      <PageHeader
        eyebrow={landing ? "Content" : "Administration"}
        title={landing ? "Landing page" : "Site settings"}
        subtitle={
          landing
            ? undefined
            : "Organisation details, membership fees and registration. Home page content is under Landing page."
        }
        actions={
          <Stack direction="row" spacing={1}>
            {landing && (
              <Button variant="outlined" endIcon={<OpenInNewRounded />} component="a" href="/" target="_blank" rel="noreferrer">
                View site
              </Button>
            )}
            <Button variant="contained" startIcon={<SaveIcon />} disabled={saving || isLoading} onClick={onSave}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </Stack>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Failed to load settings")}
        </Alert>
      )}

      {isLoading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Box component="form" onSubmit={onSave}>
          {!landing && (
            <>
              <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
                {TABS.map(label => (
                  <Tab key={label} label={label} />
                ))}
              </Tabs>
              <Alert severity="info" sx={{ mb: 2 }}>
                Home page text, photos and sections are edited under <Link href="/dashboard/landing">Landing page</Link>.
              </Alert>
            </>
          )}

          {!landing && tab === 0 && (
            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <CardHeader title="Organisation" subheader="Shown on the public site and in emails" />
              <CardContent>
                <Stack spacing={2}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField label="Site name" value={form.site.name} onChange={text("site", "name")} required fullWidth />
                    <TextField label="Short name" value={form.site.shortName} onChange={text("site", "shortName")} required sx={{ minWidth: 160 }} />
                  </Stack>
                  <TextField label="Tagline" value={form.site.tagline} onChange={text("site", "tagline")} fullWidth />
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField label="Contact email" type="email" value={form.site.contactEmail} onChange={text("site", "contactEmail")} fullWidth />
                    <TextField label="Contact phone" value={form.site.contactPhone} onChange={text("site", "contactPhone")} fullWidth />
                  </Stack>
                  <TextField label="Address" value={form.site.address} onChange={text("site", "address")} fullWidth multiline minRows={2} />
                </Stack>
              </CardContent>
            </Card>
          )}

          {!landing && tab === 1 && (
            <Stack spacing={3}>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardHeader title="Membership fees" subheader="One-time fee per membership type, paid online. Shown on the home page and the registration form." />
                <CardContent>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField label="General membership (BDT)" type="number" value={form.payment.feeBkash} onChange={number("payment", "feeBkash")} required fullWidth helperText="Plot owner" />
                    <TextField label="Associate membership (BDT)" type="number" value={form.payment.feeBkashAssociate} onChange={number("payment", "feeBkashAssociate")} required fullWidth helperText="Family member of a plot owner" />
                  </Stack>
                </CardContent>
              </Card>
              <GatewaySettingsCard onSaved={msg => setToast({ open: true, msg, sev: "success" })} onError={showError} />
            </Stack>
          )}

          {!landing && tab === 3 && <MailSettingsCard onSaved={msg => setToast({ open: true, msg, sev: "success" })} onError={showError} />}

          {!landing && tab === 2 && (
            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <CardHeader title="Registration" subheader="Open or close new membership applications" />
              <CardContent>
                <Stack spacing={2}>
                  <FormControlLabel
                    control={<Switch checked={form.registration.open} onChange={e => update("registration", "open")(e.target.checked)} />}
                    label={form.registration.open ? "Registration is open" : "Registration is closed"}
                  />
                  <TextField
                    label="Message shown when closed"
                    value={form.registration.closedMessage}
                    onChange={text("registration", "closedMessage")}
                    fullWidth
                    multiline
                    minRows={2}
                  />
                </Stack>
              </CardContent>
            </Card>
          )}

          {landing && (
            <Box>
              {/* One tab per part of the home page; a part that is switched off is greyed. */}
              <Tabs value={current.key} onChange={(_, v) => setSection(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2 }}>
                {landingSections.map(x => (
                  <Tab key={x.key} value={x.key} label={x.label} sx={isOn(x.block) ? undefined : { color: "text.disabled", textDecoration: "line-through" }} />
                ))}
              </Tabs>
              <Card variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 } }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2} sx={{ mb: 2.5 }}>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    <Typography sx={{ fontWeight: 800, fontSize: "1.2rem" }}>{current.label}</Typography>
                    <Tooltip title={placeholderHelp}>
                      <HelpOutlineRounded fontSize="small" sx={{ color: "text.disabled" }} />
                    </Tooltip>
                  </Stack>
                  {current.block && <FormControlLabel labelPlacement="start" label={isOn(current.block) ? "On" : "Off"} control={<Switch checked={isOn(current.block)} onChange={e => setOn(current.block!, e.target.checked)} />} sx={{ mr: 0 }} />}
                </Stack>
                {(current.key === "hero" || current.key === "ad") && <HeroPreview settings={form} />}
                {current.body}
              </Card>
            </Box>
          )}
        </Box>
      )}

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast(t => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity={toast.sev} variant="filled" onClose={() => setToast(t => ({ ...t, open: false }))}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </PageGate>
  );
}
