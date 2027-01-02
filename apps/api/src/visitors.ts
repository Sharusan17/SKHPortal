import type { Request } from "express";

const HOUR = 60 * 60 * 1000;

function visitor(req: Request) {
  const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  return fwd || req.socket.remoteAddress || "unknown";
}

/** A check that lets each visitor through so many times an hour. */
export function hourly(limit: number) {
  const hits = new Map<string, number[]>();
  return (req: Request) => {
    const who = visitor(req);
    const now = Date.now();
    const recent = (hits.get(who) ?? []).filter((t) => now - t < HOUR);
    const ok = recent.length < limit;
    if (ok) recent.push(now);
    if (hits.size > 5000) hits.clear(); // keep memory bounded
    hits.set(who, recent);
    return ok;
  };
}
