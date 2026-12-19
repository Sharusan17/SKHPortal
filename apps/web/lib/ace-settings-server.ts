import { cache } from "react";
import { toSettings, type AceSettings } from "./ace-settings";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** The site settings for this request (fetched once per page render; defaults if the API is down). */
export const getAceSettings = cache(async (): Promise<AceSettings> => {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(`${API}/api/settings`, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    return toSettings(res.ok ? await res.json() : {});
  } catch {
    return toSettings();
  }
});
