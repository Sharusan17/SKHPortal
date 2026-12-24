import { cache } from "react";
import { apiUrl } from "./api";
import { toSettings, type SiteSettings } from "./settings";
import type { Site } from "./site";

/** A site's settings for this request (fetched once per page render; the brand's defaults if the API is down). */
export const getSettings = cache(async (site: Site): Promise<SiteSettings> => {
  try {
    const res = await fetch(apiUrl(site, "/settings"), { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return toSettings(site.brand, res.ok ? await res.json() : {});
  } catch {
    return toSettings(site.brand);
  }
});
