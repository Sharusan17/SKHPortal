import { Router } from "express";
import { PRIVATE_SETTINGS, storedSettings } from "../alerts";
import { siteOf } from "../businesses";

const router = Router();

// GET /api/settings: website settings edited in the dealer kit (hours, contact details, socials,
// announcement). Only keys that were changed are stored; the website fills in its own defaults.
router.get("/", async (_req, res) => {
  try {
    const stored = await storedSettings(siteOf(res));
    res.set("Cache-Control", "no-store");
    // email settings (where alerts go, which are on) stay private to the dealer kit
    res.json(Object.fromEntries(Object.entries(stored).filter(([key]) => !PRIVATE_SETTINGS.includes(key))));
  } catch (err) {
    console.error("GET /api/settings failed:", err);
    res.json({}); // the website falls back to its defaults
  }
});

export default router;
