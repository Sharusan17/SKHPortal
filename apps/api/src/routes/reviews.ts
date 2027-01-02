import { Router } from "express";
import { siteOf } from "../businesses";
import { push } from "../push";
import { hourly } from "../visitors";

// Customer reviews for ACE: sent from its "Leave us a review" page, shown once the dealer kit says so
// (apps/admin/api/reviews.py).

const router = Router();
const AREAS = ["motors", "autocare"] as const;
const AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000; // one review per customer and area in this long
const allowed = hourly(5);

type Clean = { area: string; service: string | null; name: string; stars: number; text: string; contact: string };

/** A phone number or email, tidied so the same one always looks the same; null if it is neither. */
export function cleanContact(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (s.length > 120) return null;
  if (s.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.toLowerCase() : null;
  if (!/^[0-9+()\s-]+$/.test(s)) return null;
  const digits = s.replace(/\D/g, "").replace(/^00/, "").replace(/^44\(?0?/, "0");
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** Checks a review. Returns it tidied, or a message for the customer. */
export function cleanReview(body: Record<string, unknown>): Clean | string {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const area = str(body.area), name = str(body.name).replace(/\s+/g, " "), text = str(body.text), service = str(body.service);
  const stars = body.stars;
  if (!AREAS.some((a) => a === area)) return "Pick who you used.";
  if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 1 || stars > 5) return "Pick 1 to 5 stars.";
  if (text.length < 10) return "Write a few words about how it went.";
  if (text.length > 600) return "Please keep your review to 600 characters.";
  if (!name || name.length > 60) return "Add the name to show with your review.";
  if (service.length > 60) return "Pick the service you had.";
  const contact = cleanContact(body.contact);
  if (!contact) return "Add a phone number or email we can check.";
  if (body.agreed !== true) return "Tick the box so we can show your review.";
  return { area, service: area === "autocare" && service ? service : null, name, stars, text, contact };
}

// Only ACE has reviews: nobody else's website can send or show any.
router.use((_req, res, next) => (siteOf(res).business.key === "ace" ? next() : res.status(404).json({ error: "No reviews here." })));

// GET /api/reviews: the ones on the website, newest first. Never the contact details.
router.get("/", async (_req, res) => {
  try {
    const rows = await siteOf(res).prisma.review.findMany({
      where: { status: "shown" }, orderBy: { createdAt: "desc" }, take: 60,
      select: { id: true, area: true, service: true, name: true, stars: true, text: true },
    });
    res.set("Cache-Control", "no-store");
    res.json(rows);
  } catch (err) {
    console.error("GET /api/reviews failed:", err);
    res.status(500).json({ error: "Could not load reviews" });
  }
});

// POST /api/reviews: a customer's review. It waits in the dealer kit until someone shows it.
router.post("/", async (req, res) => {
  const site = siteOf(res);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.website) return res.status(201).json({ ok: true }); // a box people can't see: only robots fill it in
  const r = cleanReview(body);
  if (typeof r === "string") return res.status(400).json({ error: r });
  try {
    const before = await site.prisma.review.findFirst({
      where: { contact: r.contact, area: r.area, createdAt: { gte: new Date(Date.now() - AGAIN_AFTER) } }, select: { id: true },
    });
    if (before) return res.status(409).json({ error: "We’ve already got a review from you. Call us if you’d like to change it." });
    if (!allowed(req)) return res.status(429).json({ error: "Too many reviews from here just now. Please try again in an hour." });
    const saved = await site.prisma.review.create({ data: r, select: { id: true } });
    res.status(201).json({ ok: true });
    void push(site, "messages", {
      title: "New customer review", body: `${r.name}, ${r.stars} star${r.stars === 1 ? "" : "s"}: ${r.text}`, tag: `review:${saved.id}`, url: "/admin/inbox?kind=review",
    });
  } catch (err) {
    console.error("POST /api/reviews failed:", err);
    res.status(500).json({ error: "Could not save your review" });
  }
});

export default router;
