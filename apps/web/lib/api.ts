// SKHPortal frontend — backend API client.

import type { Vehicle } from "./cars";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

// ── Reads (used in server components) ──

export async function getVehicles(opts: { sold?: boolean } = {}): Promise<Vehicle[]> {
  const res = await fetch(`${API_URL}/api/vehicles${opts.sold ? "?sold=1" : ""}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load vehicles");
  return res.json();
}

export async function getVehicle(slug: string): Promise<Vehicle | null> {
  const res = await fetch(`${API_URL}/api/vehicles/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to load vehicle");
  return res.json();
}

/** Latest ACE Instagram posts from the backend. Never throws: an empty list means "show stock photos". */
export async function getInstagramPosts(): Promise<{ image: string; url: string; alt: string }[]> {
  try {
    const res = await fetch(`${API_URL}/api/instagram`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { posts?: { image: string; url: string; caption: string }[] };
    return (body.posts ?? []).map((p) => ({ image: p.image, url: p.url, alt: p.caption || "ACE Prestige Motors post" }));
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

export async function createEnquiry(input: EnquiryInput): Promise<void> {
  const res = await fetch(`${API_URL}/api/enquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Could not send enquiry");
}

export type ReservationInput = {
  name: string;
  email: string;
  phone: string;
  vehicleId: string;
};

export async function createReservation(input: ReservationInput): Promise<{ ref: string }> {
  const res = await fetch(`${API_URL}/api/reservations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Could not create reservation");
  return res.json();
}
