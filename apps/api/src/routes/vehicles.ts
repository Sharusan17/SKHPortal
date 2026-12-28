import { Router } from "express";
import { siteOf } from "../businesses";

const router = Router();

// What a sold car went for is nobody's business: its price never leaves here.
const noSoldPrice = <T extends { status: string }>(v: T) =>
  v.status === "SOLD" ? { ...v, price: 0, monthly: 0, wasPrice: null } : v;

// GET /api/vehicles: cars for sale and reserved ones (newest/featured first).
// ?sold=1 adds sold cars after them, for the stock page's "Show sold cars" toggle.
router.get("/", async (req, res) => {
  const withSold = req.query.sold === "1" || req.query.sold === "true";
  try {
    const vehicles = await siteOf(res).prisma.vehicle.findMany({
      where: { status: { in: withSold ? ["AVAILABLE", "RESERVED", "SOLD"] : ["AVAILABLE", "RESERVED"] } },
      orderBy: [{ status: "asc" }, { featured: "desc" }, { createdAt: "desc" }],
      include: { images: { orderBy: { position: "asc" } } },
    });
    res.json(vehicles.map(noSoldPrice));
  } catch (err) {
    console.error("GET /api/vehicles failed:", err);
    res.status(500).json({ error: "Could not load vehicles" });
  }
});

// GET /api/vehicles/:slug: a single vehicle (any status, so its page still loads).
router.get("/:slug", async (req, res) => {
  try {
    const vehicle = await siteOf(res).prisma.vehicle.findUnique({
      where: { slug: req.params.slug },
      include: { images: { orderBy: { position: "asc" } } },
    });
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    res.json(noSoldPrice(vehicle));
  } catch (err) {
    console.error("GET /api/vehicles/:slug failed:", err);
    res.status(500).json({ error: "Could not load vehicle" });
  }
});

// POST /api/vehicles/:slug/view: one page view (the car page sends it once per visit).
// Shown per car in the dealer kit. Example cars aren't counted.
router.post("/:slug/view", async (req, res) => {
  const slug = req.params.slug;
  if (slug.startsWith("example-")) return res.status(204).end();
  try {
    await siteOf(res).prisma.vehicle.updateMany({ where: { slug }, data: { views: { increment: 1 } } });
  } catch (err) {
    console.error("POST /api/vehicles/:slug/view failed:", err);
  }
  res.status(204).end();
});

export default router;
