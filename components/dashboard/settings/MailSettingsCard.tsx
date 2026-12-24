"use client";

// Site settings → Email: the SMTP account the website sends mail through.
// Saved on its own (not with "Save settings"); the password is write-only.
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { Alert, Button, Card, CardContent, CardHeader, Chip, CircularProgress, Divider, Stack, TextField } from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import SendRounded from "@mui/icons-material/SendRounded";
import { apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { MailSettingsResponse, TestMailResponse } from "@/types/api";

type Form = { host: string; port: string; user: string; password: string; fromEmail: string; fromName: string };
const EMPTY: Form = { host: "", port: "587", user: "", password: "", fromEmail: "", fromName: "" };

const STATE = {
  dashboard: { label: "On · this account", color: "success" },
  environment: { label: "On · server default", color: "info" },
  none: { label: "Off", color: "default" },
} as const;

export default function MailSettingsCard({ onSaved, onError }: { onSaved: (msg: string) => void; onError: (msg: string) => void }) {
  const { data, isLoading, mutate } = useSWR<MailSettingsResponse>("/api/admin/mail", apiGet);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const m = data?.mail;

  useEffect(() => {
    if (m) setForm({ host: m.host, port: String(m.port), user: m.user, password: "", fromEmail: m.fromEmail, fromName: m.fromName });
  }, [m]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }));

  async function save() {
    setSaving(true);
    try {
      const res = await apiPut<MailSettingsResponse>("/api/admin/mail", {
        // Clearing the login switches this off. An empty server means Gmail.
        enabled: Boolean(form.user.trim()),
        host: form.host,
        port: Number(form.port) || 587,
        // 465 is the one port that starts encrypted; the others upgrade after connecting.
        secure: Number(form.port) === 465,
        user: form.user,
        password: form.password || undefined,
        fromName: form.fromName,
        fromEmail: form.fromEmail,
      });
      await mutate(res, { revalidate: false });
      set("password", "");
      onSaved("Email settings saved");
    } catch (err) {
      onError(errorMessage(err, "Could not save the email settings"));
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    try {
      const res = await apiPost<TestMailResponse>("/api/admin/mail/test", { to: testTo });
      onSaved(`Test email sent to ${testTo}${res.source === "environment" ? " (using the server default)" : ""}. Check the inbox and the spam folder.`);
    } catch (err) {
      onError(errorMessage(err, "The test email could not be sent"));
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardHeader
        title="Outgoing email"
        subheader="The account the website sends from: application copies, password links and payment receipts."
        action={m && <Chip size="small" color={STATE[m.activeSource].color} label={STATE[m.activeSource].label} sx={{ mt: 1, mr: 1 }} />}
      />
      <CardContent>
        {isLoading ? (
          <CircularProgress size={24} />
        ) : (
          <Stack spacing={2}>
            {m?.activeSource === "none" && <Alert severity="warning">Email is not set up, so the website can&apos;t send any email.</Alert>}
            {m?.activeSource === "environment" && <Alert severity="info">Email is being sent with the server&apos;s built-in settings. Save an email account here to use your own account instead.</Alert>}
            {m?.passwordUnreadable && <Alert severity="error">The saved password can no longer be read (the server secret changed). Enter it again.</Alert>}

            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Mail server" value={form.host} onChange={e => set("host", e.target.value)} fullWidth autoComplete="off" placeholder="smtp-relay.brevo.com" helperText="From your email service. Empty means Gmail." />
              <TextField label="Port" type="number" value={form.port} onChange={e => set("port", e.target.value)} autoComplete="off" sx={{ width: { sm: 140 }, flexShrink: 0 }} helperText="Usually 587 or 2525." />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Login" value={form.user} onChange={e => set("user", e.target.value)} fullWidth autoComplete="off" placeholder="office@gmail.com" helperText="The login your email service gives you. For Gmail, the Gmail address." />
              <TextField
                label="Password or key"
                type="password"
                value={form.password}
                onChange={e => set("password", e.target.value)}
                fullWidth
                autoComplete="new-password"
                placeholder={m?.hasPassword ? "•••••••• (saved)" : ""}
                InputLabelProps={{ shrink: Boolean(m?.hasPassword || form.password) }}
                helperText={m?.hasPassword ? "Leave empty to keep the saved one." : "The SMTP key of your email service. For Gmail, an app password."}
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Sender email" type="email" value={form.fromEmail} onChange={e => set("fromEmail", e.target.value)} fullWidth autoComplete="off" placeholder="noreply@pns-bd.org" helperText="The address members see. Empty means the login." />
              <TextField label="Sender name" value={form.fromName} onChange={e => set("fromName", e.target.value)} fullWidth autoComplete="off" placeholder="Purbachal Newtown Society" />
            </Stack>
            <div>
              <Button type="button" variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save email settings"}
              </Button>
            </div>

            <Divider />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "flex-start" }}>
              <TextField
                label="Send a test email to"
                type="email"
                size="small"
                value={testTo}
                onChange={e => setTestTo(e.target.value)}
                sx={{ flex: 1, maxWidth: { sm: 360 } }}
                helperText="Uses the saved settings. Save first if you changed something."
              />
              <Button type="button" variant="outlined" startIcon={<SendRounded />} onClick={test} disabled={testing || !testTo} sx={{ mt: { sm: 0.25 } }}>
                {testing ? "Sending…" : "Send test"}
              </Button>
            </Stack>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
