import { Router } from "express";
import { prisma } from "../db";

const router = Router();

// GET /api/vehicles — all available vehicles (newest/featured first).
// ?sold=1 adds sold cars after them, for the stock page's "Show sold cars" toggle.
router.get("/", async (req, res) => {
  const withSold = req.query.sold === "1" || req.query.sold === "true";
  try {
    const vehicles = await prisma.vehicle.findMany({
      where: withSold ? { status: { in: ["AVAILABLE", "SOLD"] } } : { status: "AVAILABLE" },
      orderBy: [{ status: "asc" }, { featured: "desc" }, { createdAt: "desc" }],
      include: { images: { orderBy: { position: "asc" } } },
    });
    res.json(vehicles);
  } catch (err) {
    console.error("GET /api/vehicles failed:", err);
    res.status(500).json({ error: "Could not load vehicles" });
  }
});

// GET /api/vehicles/:slug — a single vehicle (any status, so its page still loads).
router.get("/:slug", async (req, res) => {
  try {
    const vehicle = await prisma.vehicle.findUnique({
      where: { slug: req.params.slug },
      include: { images: { orderBy: { position: "asc" } } },
    });
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    res.json(vehicle);
  } catch (err) {
    console.error("GET /api/vehicles/:slug failed:", err);
    res.status(500).json({ error: "Could not load vehicle" });
  }
});

export default router;
