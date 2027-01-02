import "dotenv/config";
import express from "express";
import { findSite, served } from "./businesses";
import cors from "cors";
import vehicles from "./routes/vehicles";
import enquiries from "./routes/enquiries";
import reservations from "./routes/reservations";
import instagram from "./routes/instagram";
import reviews from "./routes/reviews";
import settings from "./routes/settings";
import vehicleLookup from "./routes/vehicleLookup";
import instantValuation from "./routes/instantValuation";
import autocareCar from "./routes/autocareCar";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Allow the frontend origin(s). Comma-separate multiple in CORS_ORIGIN.
const listed = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
// ACE's own domain is allowed as soon as ACE_URL is set, with and without www.
const ace = process.env.ACE_URL?.trim().replace(/\/+$/, "");
const origins = listed.length && ace
  ? [...listed, ace, ace.includes("://www.") ? ace.replace("://www.", "://") : ace.replace("://", "://www.")]
  : listed;

app.use(cors(origins.length ? { origin: origins } : undefined));
// Enquiries may carry up to 6 shrunk photos, so they get a bigger body limit; everything else keeps the default.
app.use("/api/enquiries", express.json({ limit: "15mb" }));
app.use(express.json());

// Every request is tied to one business here (?business=ace). One that isn't known gets nothing: it never
// falls back to another's.
app.use("/api", (req, res, next) => {
  const site = findSite(req.query);
  if (!site) return res.status(404).json({ error: "No such business here." });
  res.locals.site = site;
  next();
});

const SERVICE = "dealerportal-backend";

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: SERVICE, businesses: served(), time: new Date().toISOString() });
});

app.use("/api/vehicles", vehicles);
app.use("/api/enquiries", enquiries);
app.use("/api/reservations", reservations);
app.use("/api/instagram", instagram);
app.use("/api/reviews", reviews);
app.use("/api/settings", settings);
app.use("/api/vehicle-lookup", vehicleLookup);
app.use("/api/instant-valuation", instantValuation);
app.use("/api/autocare-car", autocareCar);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`${SERVICE} listening on :${PORT}`);
});
