import "dotenv/config";
import express from "express";
import cors from "cors";
import vehicles from "./routes/vehicles";
import enquiries from "./routes/enquiries";
import reservations from "./routes/reservations";
import instagram from "./routes/instagram";
import settings from "./routes/settings";
import vehicleLookup from "./routes/vehicleLookup";
import instantValuation from "./routes/instantValuation";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Allow the frontend origin(s). Comma-separate multiple in CORS_ORIGIN.
const origins = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors(origins.length ? { origin: origins } : undefined));
// Enquiries may carry up to 6 shrunk photos, so they get a bigger body limit; everything else keeps the default.
app.use("/api/enquiries", express.json({ limit: "15mb" }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "skhportal-backend", time: new Date().toISOString() });
});

app.use("/api/vehicles", vehicles);
app.use("/api/enquiries", enquiries);
app.use("/api/reservations", reservations);
app.use("/api/instagram", instagram);
app.use("/api/settings", settings);
app.use("/api/vehicle-lookup", vehicleLookup);
app.use("/api/instant-valuation", instantValuation);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`SKHPortal backend listening on :${PORT}`);
});
