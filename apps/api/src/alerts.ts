// Email alert to the dealer when a website enquiry or reservation comes in.
// Sent through Resend (https://resend.com) only when RESEND_API_KEY is set; otherwise it does nothing
// and the enquiry is still saved and shown in the dealer kit inbox. It goes to ALERT_EMAIL if set,
// else the contact email from the dealer kit's website settings, else the footer address.
// A failed alert is logged and never stops the customer's request.

import { prisma } from "./db";

/** The footer address on the website (apps/web/lib/ace-settings.ts default). */
export const DEFAULT_ALERT_EMAIL = "aceprestigemotors@outlook.com";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type AlertRow = [label: string, value: unknown];

export function alertsEnabled() {
  return !!process.env.RESEND_API_KEY?.trim();
}

async function recipients(): Promise<string[]> {
  const fromEnv = process.env.ALERT_EMAIL?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  if (fromEnv.length) return fromEnv;
  try {
    const row = await (prisma as any).siteSetting?.findUnique({ where: { key: "email" } });
    const v = typeof row?.value === "string" ? row.value.trim() : "";
    if (/^[^\s@]+@[^\s@]+$/.test(v)) return [v];
  } catch {
    // settings table not reachable: use the footer address
  }
  return [DEFAULT_ALERT_EMAIL];
}

/** Build the alert (exported for tests). */
export function buildAlert(subject: string, rows: AlertRow[], message?: string) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "");
  const text = [subject, "", ...shown.map(([k, v]) => `${k}: ${v}`), ...(message ? ["", message] : []), "", "Open the dealer kit inbox to reply."].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;color:#0b0b0b;max-width:560px">
<div style="background:#0d1012;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0;border-bottom:3px solid #2CD4E6">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#2CD4E6">ACE Prestige Motors website</div>
<div style="font-size:20px;font-weight:bold;margin-top:4px">${esc(subject)}</div></div>
<table style="width:100%;border-collapse:collapse;border:1px solid #DDE6E9;border-top:0">
${shown.map(([k, v]) => `<tr><td style="padding:10px 16px;color:#4a5a5e;width:34%;border-bottom:1px solid #EEF3F5">${esc(k)}</td><td style="padding:10px 16px;font-weight:bold;border-bottom:1px solid #EEF3F5">${esc(v)}</td></tr>`).join("\n")}
</table>
${message ? `<div style="padding:16px;border:1px solid #DDE6E9;border-top:0;white-space:pre-wrap;line-height:1.5">${esc(message)}</div>` : ""}
<p style="color:#4a5a5e;font-size:13px">Open the dealer kit inbox to reply.</p></div>`;
  return { subject: `ACE website: ${subject}`, text, html };
}

/** Send an alert; resolves quietly whether or not it worked. */
export async function sendAlert(subject: string, rows: AlertRow[], message?: string, replyTo?: string) {
  if (!alertsEnabled()) return;
  const mail = buildAlert(subject, rows, message);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.ALERT_FROM?.trim() || "ACE Website <onboarding@resend.dev>",
        to: await recipients(),
        reply_to: replyTo && /^[^\s@]+@[^\s@]+$/.test(replyTo) ? replyTo : undefined,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Alert email failed:", res.status, (await res.text()).slice(0, 200));
  } catch (err) {
    console.error("Alert email failed:", err instanceof Error ? err.message : err);
  }
}
