import { Router } from "express";
import { siteOf } from "../businesses";
import { notify, type AlertType } from "../alerts";
import { push } from "../push";

const KIND: Record<string, string> = { valuation: "Valuation request", aftersale: "Aftersale request", sourcing: "Car sourcing request", autocare: "Autocare booking request", car: "Car enquiry" };

// The same words as the admin's own notifications (NEW_TITLES in apps/admin/api/web_inbox.py)
const NEW_TITLE: Record<string, string> = { valuation: "New valuation request", aftersale: "New aftersale request", sourcing: "New car sourcing request", autocare: "New Autocare booking" };
const OWN_ALERT: AlertType[] = ["valuation", "aftersale", "sourcing", "autocare"]; // the rest count as enquiries

const router = Router();

// Optional photos sent with an enquiry, as data URLs ("data:image/jpeg;base64,...").
// The website shrinks them on the phone first, so these limits are generous but keep abuse out.
export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP"],
];

/** Decode and check photo data URLs. Returns the photos, or an error message for the customer. */
export function parsePhotos(raw: unknown): { mime: string; data: Buffer }[] | string {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return "photos must be a list";
  if (raw.length > MAX_PHOTOS) return `Please attach up to ${MAX_PHOTOS} photos.`;
  const out: { mime: string; data: Buffer }[] = [];
  for (const item of raw) {
    const m = typeof item === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(item) : null;
    if (!m) return "Photos must be JPEG, PNG or WebP images.";
    const data = Buffer.from(m[2], "base64");
    if (data.length > MAX_PHOTO_BYTES) return "One of the photos is too large.";
    const kind = SIGNATURES.find(([, ok]) => ok(data));
    if (!kind || kind[0] !== m[1]) return "One of the files isn't a photo we can read.";
    out.push({ mime: kind[0], data });
  }
  return out;
}

// POST /api/enquiries: general or per-vehicle enquiry, with optional photos.
router.post("/", async (req, res) => {
  const site = siteOf(res);
  const { prisma } = site;
  const { name, email, phone, division, message, vehicleId, photos } = req.body ?? {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: "name, email and message are required" });
  }
  const parsed = parsePhotos(photos);
  if (typeof parsed === "string") return res.status(400).json({ error: parsed });
  try {
    const enquiry = await prisma.enquiry.create({
      data: {
        name,
        email,
        phone: phone || null,
        division: division || "general",
        message,
        vehicleId: vehicleId || null,
        photos: parsed.length ? { create: parsed } : undefined,
      },
    });
    res.status(201).json({ id: enquiry.id, createdAt: enquiry.createdAt, photos: parsed.length });
    // Email the dealer (only if alerts are set up); never holds up the customer.
    const car = vehicleId ? await prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { name: true, price: true, status: true } }).catch(() => null) : null;
    const kind = KIND[enquiry.division] ?? (car ? "Car enquiry" : "Website enquiry");
    const type: AlertType = OWN_ALERT.find((t) => t === enquiry.division) ?? "enquiry";
    const carLine = car ? `${car.name} (${car.status === "SOLD" ? "sold" : `£${car.price.toLocaleString("en-GB")}`})` : undefined;
    const title = NEW_TITLE[enquiry.division] ?? (enquiry.vehicleId ? "New car enquiry" : "New website message");
    void push(site, "messages", {
      title: car ? `${title}: ${car.name}` : title, body: `${name}: ${message}`, tag: `enquiry:${enquiry.id}`, url: "/admin/inbox",
    });
    void notify(site, {
      type,
      subject: `${kind} from ${name}`,
      rows: [
        ["Name", name],
        ["Phone", phone],
        ["Email", email],
        ["Car", carLine],
        ["Photos", parsed.length || undefined],
      ],
      message,
      customer: { name, email },
      customerRows: [["Car", carLine]],
    });
  } catch (err) {
    console.error("POST /api/enquiries failed:", err);
    res.status(500).json({ error: "Could not save enquiry" });
  }
});

export default router;
