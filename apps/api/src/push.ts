// Alerts on the dealer's phones and computers when a website message or reservation comes in. They're sent from here,
// not the admin, because the admin may be asleep. The devices, what each person wants and the signing keys
// are kept by the admin, in its own section of the database (apps/admin/api/alerts.py); keep the two in step.
//
// Never holds up or fails the customer's request.
import webpush from "web-push";
import type { Site } from "./businesses";

type Kind = "messages" | "reservations";
export type Push = { title: string; body: string; tag: string; url: string };
type Device = { id: number; endpoint: string; p256dh: string; auth: string; prefs: string | null };

const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KEEP_TRYING = 24 * 3600;

const wants = (prefs: string | null): Record<string, unknown> => {
  try { return JSON.parse(prefs ?? "{}") ?? {}; } catch { return {}; }
};
const short = (text: string, most = 140) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= most ? t : `${t.slice(0, most - 1).trimEnd()}…`;
};

/** Who the push services can contact about these alerts: the website that sends them. */
const contact = (site: Site) => (site.business.key === "ace" && process.env.ACE_URL?.trim()) || "https://www.skhinc.co.uk";

type Send = typeof webpush.sendNotification;

export async function push(site: Site, kind: Kind, message: Push, send: Send = webpush.sendNotification.bind(webpush)): Promise<void> {
  const { prisma, business } = site;
  const s = business.adminSchema;
  if (!PLAIN.test(s)) return;
  try {
    const [there] = await prisma.$queryRawUnsafe<{ t: string | null }[]>(`SELECT to_regclass('"${s}".push_devices')::text AS t`);
    if (!there?.t) return; // the admin hasn't been updated yet
    const devices = await prisma.$queryRawUnsafe<Device[]>(
      `SELECT d.id, d.endpoint, d.p256dh, d.auth, a.prefs FROM "${s}".push_devices d LEFT JOIN "${s}".alert_prefs a ON a.email = d.email
       WHERE d.owner = 1 OR EXISTS (SELECT 1 FROM "${s}".users u WHERE lower(u.email) = d.email AND u.active = 1 AND u.role <> 'marketer')`);
    const to = devices.map((d) => ({ ...d, wants: wants(d.prefs) })).filter((d) => d.wants[kind] !== false);
    if (!to.length) return;
    const [row] = await prisma.$queryRawUnsafe<{ value: string }[]>(`SELECT value FROM "${s}".app_settings WHERE key = 'push_keys'`);
    if (!row) return;
    const keys = JSON.parse(row.value) as { public: string; private: string };
    await Promise.all(to.map(async (d) => {
      try {
        await send({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          JSON.stringify({ ...message, body: short(message.body), icon: business.key, silent: d.wants.sound === false }),
          { vapidDetails: { subject: contact(site), publicKey: keys.public, privateKey: keys.private }, TTL: KEEP_TRYING, urgency: "high", timeout: 8000 });
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        // Gone for good: alerts were turned off on it, or the browser was removed.
        if (code === 404 || code === 410) await prisma.$executeRawUnsafe(`DELETE FROM "${s}".push_devices WHERE id = $1`, d.id);
        else console.error(`Alert not sent: ${code ?? (err instanceof Error ? err.name : "unknown")}`);
      }
    }));
  } catch (err) {
    console.error("Alerts failed:", err instanceof Error ? err.message : err);
  }
}
