"use client";

// Site settings → Email: the SMTP account the website sends mail through.
// Saved on its own (not with "Save settings"); the password is write-only.
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { Alert, Button, Card, CardContent, CardHeader, Chip, CircularProgress, Divider, Stack, TextField, Typography } from "@mui/material";
import LinkRounded from "@mui/icons-material/LinkRounded";
import SaveIcon from "@mui/icons-material/Save";
import SendRounded from "@mui/icons-material/SendRounded";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { ConnectGmailResponse, MailSettingsResponse, TestMailResponse } from "@/types/api";

type Form = { host: string; port: string; user: string; password: string; fromEmail: string; fromName: string };
const EMPTY: Form = { host: "", port: "587", user: "", password: "", fromEmail: "", fromName: "" };

/** What Google sent the browser back with (?gmail=…), in words. */
const GMAIL_RESULT: Record<string, string> = {
  state: "That Gmail connection took too long or was started somewhere else. Try again.",
  denied: "Permission was not given on Google's page, so Gmail is not connected.",
  client: "Google did not accept the client ID or client secret. Check them in Google Cloud.",
  other: "Gmail could not be connected. Try again.",
};

const STATE = {
  gmail: { label: "On · Gmail", color: "success" },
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
  // The client ID starts as the saved one (null = not edited yet).
  const [gmailId, setGmailId] = useState<string | null>(null);
  const [gmailSecret, setGmailSecret] = useState("");
  const gmail = { clientId: gmailId ?? m?.gmail.clientId ?? "", clientSecret: gmailSecret };
  const [connecting, setConnecting] = useState(false);
  // This card only shows its fields in the browser, after the settings load.
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  // Back from Google's consent page: say how it went, once, and tidy the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("gmail");
    if (!result) return;
    if (result === "connected") onSaved("Gmail is connected. Send a test email to check it.");
    else onError(GMAIL_RESULT[result] ?? GMAIL_RESULT.other);
    url.searchParams.delete("gmail");
    window.history.replaceState(null, "", url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connectGmail() {
    setConnecting(true);
    try {
      const res = await apiPost<ConnectGmailResponse>("/api/admin/mail/gmail", { clientId: gmail.clientId, clientSecret: gmail.clientSecret || undefined, origin: window.location.origin });
      window.location.assign(res.url);
    } catch (err) {
      onError(errorMessage(err, "Could not start connecting Gmail"));
      setConnecting(false);
    }
  }

  async function disconnectGmail() {
    setConnecting(true);
    try {
      await mutate(await apiDelete<MailSettingsResponse>("/api/admin/mail/gmail"), { revalidate: false });
      onSaved("Gmail is disconnected");
    } catch (err) {
      onError(errorMessage(err, "Could not disconnect Gmail"));
    } finally {
      setConnecting(false);
    }
  }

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

            <Stack spacing={1.5}>
              <div>
                <Typography variant="subtitle2">Gmail</Typography>
                <Typography variant="body2" color="text.secondary">
                  {m?.gmail.connected
                    ? `Connected as ${m.gmail.email || "a Gmail account"}. All email is sent from this account.`
                    : "Send from a Gmail account through Google. Works where the mail server below can't be reached."}
                </Typography>
              </div>
              {m?.gmail.connected ? (
                <div>
                  <Button type="button" variant="outlined" color="error" onClick={disconnectGmail} disabled={connecting}>
                    Disconnect Gmail
                  </Button>
                </div>
              ) : (
                <>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField label="Google client ID" value={gmail.clientId} onChange={e => setGmailId(e.target.value.trim())} fullWidth autoComplete="off" placeholder="…apps.googleusercontent.com" />
                    <TextField
                      label="Google client secret"
                      type="password"
                      value={gmail.clientSecret}
                      onChange={e => setGmailSecret(e.target.value.trim())}
                      fullWidth
                      autoComplete="new-password"
                      placeholder={m?.gmail.hasSecret ? "•••••••• (saved)" : ""}
                      InputLabelProps={{ shrink: Boolean(m?.gmail.hasSecret || gmail.clientSecret) }}
                    />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all" }}>
                    Redirect URI to add in Google Cloud: <b>{origin}/api/admin/mail/gmail/callback</b>
                  </Typography>
                  <div>
                    <Button type="button" variant="contained" startIcon={<LinkRounded />} onClick={connectGmail} disabled={connecting || !gmail.clientId || !(gmail.clientSecret || m?.gmail.hasSecret)}>
                      {connecting ? "Opening Google…" : "Connect Gmail"}
                    </Button>
                  </div>
                </>
              )}
            </Stack>
            <Divider />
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
