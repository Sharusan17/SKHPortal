// The website's calls to the backend. Every one says which site is asking, so the right business answers.

import type { Vehicle } from "./cars";
import type { Site } from "./site";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** An API address, saying which business (and which of its looks) is asking. */
export const apiUrl = (site: Site, path: string) => `${API_URL}/api${path}${path.includes("?") ? "&" : "?"}${site.query}`;

export type InstaPost = {
  id: string;
  image: string;
  images: string[];
  url: string;
  caption: string;
  fullCaption: string;
  takenAt: string | null;
  likes: number | null;
  comments: number | null;
};

// ── Reads (used in server components) ──

export async function getVehicles(site: Site, opts: { sold?: boolean } = {}): Promise<Vehicle[]> {
  const res = await fetch(apiUrl(site, `/vehicles${opts.sold ? "?sold=1" : ""}`), { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load vehicles");
  return res.json();
}

export async function getVehicle(site: Site, slug: string): Promise<Vehicle | null> {
  const res = await fetch(apiUrl(site, `/vehicles/${encodeURIComponent(slug)}`), {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to load vehicle");
  return res.json();
}

/** The business's latest Instagram posts from the backend. Never throws: an empty list means "show stock photos". */
export async function getInstagramPosts(site: Site): Promise<InstaPost[]> {
  try {
    const res = await fetch(apiUrl(site, "/instagram"), { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { posts?: Partial<InstaPost>[] };
    // older backends send fewer fields: fill the gaps so the grid and pop-up always have what they need
    return (body.posts ?? []).filter((p) => p.image && p.url).map((p) => ({
      id: p.id ?? p.url!,
      image: p.image!,
      images: p.images?.length ? p.images : [p.image!],
      url: p.url!,
      caption: p.caption ?? "",
      fullCaption: p.fullCaption ?? p.caption ?? "",
      takenAt: p.takenAt ?? null,
      likes: p.likes ?? null,
      comments: p.comments ?? null,
    }));
  } catch {
    return [];
  }
}

export type Review = { id: string; area: "motors" | "autocare"; service: string | null; name: string; stars: number; text: string };

/** The customer reviews the dealer kit has put on ACE's website, newest first. Never throws: none just hides the section. */
export async function getReviews(site: Site, area: Review["area"]): Promise<Review[]> {
  if (site.business !== "ace") return [];
  try {
    const res = await fetch(apiUrl(site, "/reviews"), { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return res.ok ? ((await res.json()) as Review[]).filter((r) => r.area === area) : [];
  } catch {
    return [];
  }
}

// ── Writes (used in the browser from client components) ──

export type EnquiryInput = {
  name: string;
  email: string;
  phone?: string;
  division?: string;
  message: string;
  vehicleId?: string;
  /** Optional photos as data URLs (JPEG), already shrunk on the device. */
  photos?: string[];
};

export async function createEnquiry(site: Site, input: EnquiryInput): Promise<void> {
  const res = await fetch(apiUrl(site, "/enquiries"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Could not send enquiry");
}

export type ReviewInput = {
  area: Review["area"]; service: string; name: string; stars: number; text: string; contact: string; agreed: boolean;
  /** a box people can't see, so only robots fill it in */
  website: string;
};

/** Sends a review. Returns what to tell the customer if it wasn't taken, or "" when it was. Throws if it didn't get there. */
export async function sendReview(site: Site, input: ReviewInput): Promise<string> {
  const res = await fetch(apiUrl(site, "/reviews"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (res.ok) return "";
  const { error } = await res.json().catch(() => ({ error: "" }));
  if (res.status >= 500 || res.status === 404 || !error) throw new Error("Could not send review");
  return error;
}

export type ReservationInput = {
  name: string;
  email: string;
  phone: string;
  vehicleId: string;
};

export async function createReservation(site: Site, input: ReservationInput): Promise<{ ref: string }> {
  const res = await fetch(apiUrl(site, "/reservations"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Could not create reservation");
  return res.json();
}

export type VehicleData = {
  reg: string;
  make: string | null;
  colour: string | null;
  year: number | null;
  firstRegistered: string | null;
  fuel: string | null;
  engineCc: number | null;
  motStatus: string | null;
  motExpiry: string | null;
  taxStatus: string | null;
  taxDue: string | null;
};

/** Whether the reg lookup is switched on (a DVLA key is set on the backend). */
export async function vehicleLookupEnabled(site: Site): Promise<boolean> {
  try {
    const res = await fetch(apiUrl(site, "/vehicle-lookup"), { cache: "no-store" });
    return res.ok && (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

/** Whether the instant price on "Sell your car" is switched on (a Vehicle Data Global key is set on the backend). */
export async function instantValuationEnabled(site: Site): Promise<boolean> {
  try {
    const res = await fetch(apiUrl(site, "/instant-valuation"), { cache: "no-store" });
    return res.ok && (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

export type InstantValuation = { offer: number | null; low: number | null; car: string | null };

/** Today's price we'd pay for a car at a mileage (from low to offer; low is null for a single price), and its
 *  make and model. Each is null if there isn't one
 *  (off, no value, busy, down). */
export async function getInstantValuation(site: Site, reg: string, mileage: number): Promise<InstantValuation> {
  try {
    const res = await fetch(apiUrl(site, "/instant-valuation"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reg, mileage }),
    });
    const body = await res.json();
    const offer = Number(body.offer), low = Number(body.low);
    const priced = res.ok && offer > 0;
    return { offer: priced ? offer : null, low: priced && low > 0 && low < offer ? low : null, car: typeof body.car === "string" && body.car ? body.car : null };
  } catch {
    return { offer: null, low: null, car: null };
  }
}

/** The DVLA's details for a reg, or the reason there are none ("not_found", "busy", "invalid", "unavailable"). */
export async function lookupVehicle(site: Site, reg: string): Promise<VehicleData | { error: string }> {
  try {
    const res = await fetch(apiUrl(site, "/vehicle-lookup"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reg }),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok ? (body as VehicleData) : { error: body.error || "unavailable" };
  } catch {
    return { error: "unavailable" };
  }
}

/** Counts one view of a car page (once per browser tab session), for the dealer kit's stats. */
export function recordView(site: Site, slug: string): void {
  try {
    const key = `viewed:${site.id}:${slug}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    fetch(apiUrl(site, `/vehicles/${encodeURIComponent(slug)}/view`), { method: "POST", keepalive: true }).catch(() => {});
  } catch {
    // private mode or blocked storage: skip
  }
}

/** Whether Autocare's "Find my car" is switched on (ACE only, needs its key on the API). */
export async function autocareCarEnabled(site: Site): Promise<boolean> {
  try {
    const res = await fetch(apiUrl(site, "/autocare-car"), { cache: "no-store" });
    return res.ok && (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

export type AutocareCar = {
  reg: string; name: string; colour: string; fuel: string; year: number | null;
  motDue: string | null; // YYYY-MM-DD
  lastMot: { date: string; miles: number | null; passed: boolean } | null;
  suggestions: { id: string; why: string }[]; // ids in sites/ace/autocare/services.ts
};

/** The car behind a reg and what may be worth booking for it. error: not_found, invalid, busy, off or unavailable. */
export async function findAutocareCar(site: Site, reg: string): Promise<{ car: AutocareCar } | { error: string }> {
  try {
    const res = await fetch(apiUrl(site, "/autocare-car"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reg }),
    });
    const body = await res.json();
    return res.ok && body.name ? { car: body } : { error: String(body.error || "unavailable") };
  } catch {
    return { error: "unavailable" };
  }
}
