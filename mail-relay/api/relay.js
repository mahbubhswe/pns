// PNS mail relay: one serverless function, nothing else.
//
// The PNS website runs on a host that blocks the SMTP ports. It posts each
// email here over HTTPS, with the SMTP account to use, and this function hands
// it to the mail server. Only a caller that sends MAIL_RELAY_SECRET (set as an
// environment variable here and on the website) is answered. Nothing is stored.
// The request shape is defined in the website's lib/server/mail/relay.ts.
const { timingSafeEqual } = require("crypto");
const nodemailer = require("nodemailer");

function allowed(given) {
  const own = process.env.MAIL_RELAY_SECRET || "";
  if (own.length < 32 || typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(own);
  return a.length === b.length && timingSafeEqual(a, b);
}

const str = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;

/** The request as an object the mailer can use, or null when it is not one we understand. */
function read(body) {
  const smtp = body && body.smtp;
  const mail = body && body.mail;
  if (!smtp || !mail) return null;
  if (!str(smtp.host, 200) || !Number.isInteger(smtp.port) || smtp.port < 1 || smtp.port > 65535 || !str(smtp.user, 200) || !str(smtp.pass, 300)) return null;
  if (!str(mail.from, 300) || !str(mail.to, 200) || !/^[^\s@,;]+@[^\s@,;]+$/.test(mail.to) || typeof mail.subject !== "string") return null;
  const attachments = Array.isArray(mail.attachments) ? mail.attachments : [];
  if (attachments.length > 5 || attachments.some(a => !a || !str(a.filename, 200) || typeof a.contentBase64 !== "string")) return null;
  return {
    smtp: { host: smtp.host, port: smtp.port, secure: smtp.secure === true, auth: { user: smtp.user, pass: smtp.pass }, connectionTimeout: 15000, greetingTimeout: 15000 },
    mail: {
      from: mail.from,
      to: mail.to,
      subject: mail.subject.slice(0, 400),
      html: typeof mail.html === "string" ? mail.html : undefined,
      text: typeof mail.text === "string" ? mail.text : undefined,
      attachments: attachments.map(a => ({ filename: a.filename, content: Buffer.from(a.contentBase64, "base64"), contentType: typeof a.contentType === "string" ? a.contentType : undefined })),
    },
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, message: "POST only" });
  if (!allowed(req.headers["x-mail-relay-secret"])) return res.status(401).json({ ok: false, message: "Not allowed" });
  const input = read(req.body);
  if (!input) return res.status(400).json({ ok: false, message: "Bad request" });
  try {
    await nodemailer.createTransport(input.smtp).sendMail(input.mail);
    return res.status(200).json({ ok: true });
  } catch (err) {
    // The mail server's own refusal goes back as it was reported, so the website can explain it.
    console.error("Relayed email failed", err && err.code, err && err.responseCode);
    // `response` is the mail server's own reply line (a reason, never a credential).
    return res.status(200).json({ ok: false, code: err && err.code, responseCode: err && err.responseCode, response: String((err && err.response) || "").slice(0, 300), message: "The mail server did not take the message." });
  }
};
