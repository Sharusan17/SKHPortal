import { Router } from "express";
import { prisma } from "../db";

const router = Router();

// GET /api/settings: website settings edited in the dealer kit (hours, contact details, socials,
// announcement). Only keys that were changed are stored; the website fills in its own defaults.
router.get("/", async (_req, res) => {
  try {
    const rows = await prisma.siteSetting.findMany();
    res.set("Cache-Control", "no-store");
    res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  } catch (err) {
    console.error("GET /api/settings failed:", err);
    res.json({}); // the website falls back to its defaults
  }
});

export default router;
