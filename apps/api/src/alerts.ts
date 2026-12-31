// Emails from the website, sent through Resend (https://resend.com) only when RESEND_API_KEY is set.
// Without it nothing is sent, and enquiries and reservations are still saved for the dealer kit inbox.
//
// 1. Alerts to the dealer: one per enquiry or reservation. They go only to the address set on the
//    dealer kit's Website page ("Send alerts to"; blank means that page's contact email). Each type
//    (enquiries, reservations, valuations, aftersale) can be switched off there.
// 2. Confirmations to the customer: "thanks, we've got it" with what happens next. Switched on or
//    off on the same page. Replies go to the dealer's contact email.
//    Note: Resend only delivers to other people's addresses once a domain is verified there. Until
//    then the customer email is refused, logged here, and the customer's request still goes through.
//
// A failed email is logged and never stops the customer's request.

import type { Look, Site } from "./businesses";

/** Settings the dealer kit saves that are about email. Never sent to the public website. */
export const PRIVATE_SETTINGS = [
  "alert_email", "alert_enquiry", "alert_reservation", "alert_valuation", "alert_aftersale", "alert_sourcing", "alert_autocare", "customer_emails",
];

/** Whose name goes on the emails, and the contact details used when the dealer kit hasn't set any (the same as
 *  that website's own defaults: apps/admin/api/site_settings.py). */
const ACE = { name: "ACE Prestige Motors", short: "ACE", foot: "ACE Prestige Motors, Ilford", from: "ALERT_FROM",
  email: "aceprestigemotors@outlook.com", phone: "07398 984736", whatsapp: "07398 984736" };
const SKH = { name: "SKH Inc", short: "SKH", foot: "SKH Inc", from: "SKH_ALERT_FROM",
  email: "info@skhinc.co.uk", phone: "07398 984736", whatsapp: "" };
type Sender = typeof ACE;
export const senderFor = (look: Look): Sender => (look === "skh" ? SKH : ACE);

/** The settings saved for this website. SKH's section also holds the ones ACE's pages at /prestige use, so
 *  SKH's own are kept beside them under "skh." names and neither ever reads the other's. */
export async function storedSettings(site: Site): Promise<Record<string, string>> {
  const rows = await site.prisma.siteSetting.findMany();
  const own = site.look === "skh";
  return Object.fromEntries(rows
    .filter((r) => r.key.startsWith("skh.") === own)
    .map((r) => [own ? r.key.slice(4) : r.key, r.value]));
}

export type AlertType = "enquiry" | "reservation" | "valuation" | "aftersale" | "sourcing" | "autocare";
export type AlertRow = [label: string, value: unknown];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Who the email comes from. Until SKH has its own sender it uses ACE's verified address under SKH's name:
 *  Resend refuses to send from an address it hasn't verified, so the alert would be lost. */
export function fromAddress(sender: Sender): string {
  const own = process.env[sender.from]?.trim();
  if (own) return own;
  const shared = process.env.ALERT_FROM?.trim() ?? "";
  return `${sender.name} <${/<([^<>]+)>/.exec(shared)?.[1].trim() || shared || "onboarding@resend.dev"}>`;
}

export function emailEnabled() {
  return !!process.env.RESEND_API_KEY?.trim();
}

/** The settings the emails need, from the dealer kit's Website page (stored as SiteSetting rows). */
export type EmailSettings = {
  alertTo: string | null; // where dealer alerts go; null = nowhere
  alertOn: Record<AlertType, boolean>;
  customerEmails: boolean;
  contactEmail: string; // reply-to on customer emails
  phone: string;
  whatsapp: boolean; // whether to offer it
};

export function readEmailSettings(stored: Record<string, string>, from: Sender): EmailSettings {
  const v = (k: string) => (typeof stored[k] === "string" ? stored[k].trim() : "");
  const contactEmail = EMAIL.test(v("email")) ? v("email") : from.email;
  const alertEmail = v("alert_email");
  return {
    alertTo: alertEmail ? (EMAIL.test(alertEmail) ? alertEmail : null) : contactEmail,
    alertOn: {
      enquiry: v("alert_enquiry") !== "off",
      reservation: v("alert_reservation") !== "off",
      valuation: v("alert_valuation") !== "off",
      aftersale: v("alert_aftersale") !== "off",
      sourcing: v("alert_sourcing") !== "off",
      autocare: v("alert_autocare") !== "off",
    },
    customerEmails: v("customer_emails") !== "off",
    contactEmail,
    phone: v("phone") || from.phone,
    whatsapp: !!(typeof stored.whatsapp === "string" ? v("whatsapp") : from.whatsapp),
  };
}

async function loadSettings(site: Site): Promise<EmailSettings> {
  let stored: Record<string, string> = {};
  try {
    stored = await storedSettings(site);
  } catch {
    // settings table not reachable: the defaults (alerts to the contact email)
  }
  return readEmailSettings(stored, senderFor(site.look));
}

function frame(eyebrow: string, title: string, body: string) {
  return `<div style="font-family:Arial,sans-serif;color:#0b0b0b;max-width:560px">
<div style="background:#0d1012;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0;border-bottom:3px solid #2CD4E6">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#2CD4E6">${esc(eyebrow)}</div>
<div style="font-size:20px;font-weight:bold;margin-top:4px">${esc(title)}</div></div>
${body}</div>`;
}

const table = (rows: AlertRow[]) => `<table style="width:100%;border-collapse:collapse;border:1px solid #DDE6E9;border-top:0">
${rows.map(([k, v]) => `<tr><td style="padding:10px 16px;color:#4a5a5e;width:34%;border-bottom:1px solid #EEF3F5">${esc(k)}</td><td style="padding:10px 16px;font-weight:bold;border-bottom:1px solid #EEF3F5">${esc(v)}</td></tr>`).join("\n")}
</table>`;

const shownRows = (rows: AlertRow[]) => rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "");

/** The dealer alert (exported for tests). */
export function buildAlert(from: Sender, subject: string, rows: AlertRow[], message?: string) {
  const shown = shownRows(rows);
  const text = [subject, "", ...shown.map(([k, v]) => `${k}: ${v}`), ...(message ? ["", message] : []), "", "Open the dealer kit inbox to reply."].join("\n");
  const html = frame(`${from.name} website`, subject, `${table(shown)}
${message ? `<div style="padding:16px;border:1px solid #DDE6E9;border-top:0;white-space:pre-wrap;line-height:1.5">${esc(message)}</div>` : ""}
<p style="color:#4a5a5e;font-size:13px">Open the dealer kit inbox to reply.</p>`);
  return { subject: `${from.short} website: ${subject}`, text, html };
}

const NEXT: Record<AlertType, { subject: string; title: string; steps: string[] }> = {
  enquiry: {
    subject: "We've got your enquiry",
    title: "Thanks, we've got your enquiry",
    steps: [
      "One of the team reads it during opening hours.",
      "We'll call or email you back with answers, and finance figures if you asked for them.",
      "If you'd like to see the car, we'll book a viewing at a time that suits you.",
    ],
  },
  reservation: {
    subject: "Your car is reserved",
    title: "Your car is reserved",
    steps: [
      "The car is now marked Reserved, so no one else can reserve it.",
      "We'll call you to confirm and take the £99 reservation fee, which is fully refundable.",
      "We'll agree a collection or delivery date with you.",
    ],
  },
  valuation: {
    subject: "We've got your valuation request",
    title: "Thanks, we've got your valuation request",
    steps: [
      "We check your car's details and photos against today's market.",
      "We'll come back to you with a price as soon as we can.",
      "If you're happy, we arrange a full appraisal and payment.",
    ],
  },
  aftersale: {
    subject: "We've got your request",
    title: "Thanks, we've got your request",
    steps: [
      "The team looks at what you need: warranty, servicing, MOT or help with your car.",
      "We'll call or email you to sort it out as soon as we can.",
    ],
  },
  sourcing: {
    subject: "We've got your car sourcing request",
    title: "Thanks, we're on the hunt for your car",
    steps: [
      "We start searching trusted trade sources and auctions for the car you described.",
      "We'll call or message you with the cars we find, with photos and history.",
      "Found the one? A 10% deposit secures it, and you pay the balance on collection.",
    ],
  },
  autocare: {
    subject: "We've got your booking request",
    title: "Thanks, we've got your booking request",
    steps: [
      "We check the diary and what your car needs.",
      "We'll call you to agree a time. Your day isn't booked until we've spoken to you.",
      "You bring the car in, and we agree the price before any work starts.",
    ],
  },
};

/** The customer's confirmation (exported for tests). */
export function buildConfirmation(from: Sender, type: AlertType, name: string, rows: AlertRow[], s: Pick<EmailSettings, "phone" | "whatsapp">) {
  const n = NEXT[type];
  const first = String(name).trim().split(/\s+/)[0] || "there";
  const shown = shownRows(rows);
  const text = [
    `Hi ${first},`, "", `${n.title}.`, "",
    ...shown.map(([k, v]) => `${k}: ${v}`), ...(shown.length ? [""] : []),
    "What happens next:", ...n.steps.map((t, i) => `${i + 1}. ${t}`), "",
    `Questions? Reply to this email, call ${s.phone}${s.whatsapp ? " or message us on WhatsApp" : ""}.`, "",
    from.foot,
  ].join("\n");
  const html = frame(from.name, n.title, `<div style="padding:16px 20px;border:1px solid #DDE6E9;border-top:0;line-height:1.5">
<p style="margin:0 0 8px">Hi ${esc(first)},</p><p style="margin:0">${esc(n.title)}. Here's what happens next.</p></div>
${shown.length ? table(shown) : ""}
<ol style="margin:0;padding:16px 20px 16px 40px;border:1px solid #DDE6E9;border-top:0;line-height:1.6">${n.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
<p style="color:#4a5a5e;font-size:13px">Questions? Reply to this email, call ${esc(s.phone)}${s.whatsapp ? " or message us on WhatsApp" : ""}.<br>${from.foot}</p>`);
  return { subject: `${from.name}: ${n.subject}`, text, html };
}

async function send(sender: Sender, to: string, mail: { subject: string; text: string; html: string }, replyTo: string | undefined, what: string) {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromAddress(sender),
        to: [to],
        reply_to: replyTo && EMAIL.test(replyTo) ? replyTo : undefined,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error(`${what} email failed:`, res.status, (await res.text()).slice(0, 200));
  } catch (err) {
    console.error(`${what} email failed:`, err instanceof Error ? err.message : err);
  }
}

/** Everything one website request sends: the dealer alert and the customer's confirmation.
 *  Resolves quietly whether or not it worked. */
export async function notify(site: Site, opts: {
  type: AlertType;
  subject: string; // dealer alert subject
  rows: AlertRow[]; // dealer alert details
  message?: string;
  customer: { name: string; email: string };
  customerRows?: AlertRow[]; // what the customer's email repeats back (car, reference)
}) {
  if (!emailEnabled()) return;
  const s = await loadSettings(site);
  const from = senderFor(site.look);
  const jobs: Promise<void>[] = [];
  if (s.alertTo && s.alertOn[opts.type]) {
    jobs.push(send(from, s.alertTo, buildAlert(from, opts.subject, opts.rows, opts.message), opts.customer.email, "Alert"));
  }
  if (s.customerEmails && EMAIL.test(opts.customer.email)) {
    jobs.push(send(from, opts.customer.email, buildConfirmation(from, opts.type, opts.customer.name, opts.customerRows ?? [], s), s.contactEmail, "Customer"));
  }
  await Promise.all(jobs);
}
