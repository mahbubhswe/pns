# PNS mail relay

One serverless function (`api/relay.js`). The PNS website runs on a host that
blocks the SMTP ports (25, 465, 587), so it posts each email here over HTTPS and
this function hands it to the mail server (for example Gmail with an app
password). Nothing is stored here.

## Deploy on Vercel

1. Vercel → Add New → Project → import this repository.
2. **Root Directory:** `mail-relay`. Framework preset: Other.
3. Environment variable `MAIL_RELAY_SECRET`: 32 or more random characters.
4. Deploy. The relay's address is `https://<project>.vercel.app/api/relay`.

## On the website's server

In `.env`:

```
MAIL_RELAY_URL="https://<project>.vercel.app/api/relay"
MAIL_RELAY_SECRET="<the same value>"
```

Restart the app. The email account itself is entered in Dashboard → Site
settings → Email, as before.

## Limits

- A request may be about 4 MB at most (email with its attachments, about 3 MB).
- Without `MAIL_RELAY_SECRET`, or with a wrong one, every request gets 401.
