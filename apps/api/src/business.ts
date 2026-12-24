// Which business this copy of the API serves. One set of code; each business has its own services and
// its own database. BUSINESS is "skh" (the default) or "ace". ACE_URL is set on SKH only, once ACE's
// own website is live: from then on this API only takes SKH's own enquiries.
export type Business = "skh" | "ace";

export function business(): Business {
  const key = process.env.BUSINESS?.trim().toLowerCase() || "skh";
  if (key !== "skh" && key !== "ace") throw new Error("BUSINESS must be skh or ace.");
  return key;
}

/** SKH, after ACE has moved to its own website. */
export const aceMoved = () => business() === "skh" && !!process.env.ACE_URL?.trim();
