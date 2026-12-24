"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { toSettings, type SiteSettings } from "@/shared/lib/settings";
import { siteFor, type Site, type SiteId } from "@/shared/lib/site";
import "./theme.css";

const Ctx = createContext<{ site: Site; settings: SiteSettings } | null>(null);

/** True when the page is shown inside the admin's Website preview (a frame on the same site). */
export function inPreview(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top && window.parent.location.origin === window.location.origin;
  } catch {
    return false; // framed by another site: not our preview
  }
}

/** Tells every component inside which site it is on, with that business's settings (hours, contact details,
 *  socials) and colours. Inside the admin's preview, unsaved changes are sent over and show straight away. */
export function SiteProvider({ id, settings, children }: { id: SiteId; settings: SiteSettings; children: React.ReactNode }) {
  const site = siteFor(id);
  const [draft, setDraft] = useState<SiteSettings | null>(null);
  useEffect(() => {
    if (!inPreview()) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (e.data?.type === "ace-preview" && e.data.settings && typeof e.data.settings === "object") {
        setDraft(toSettings(site.brand, e.data.settings));
      }
    };
    window.addEventListener("message", on);
    window.parent.postMessage({ type: "ace-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", on);
  }, [site]);
  const value = useMemo(() => ({ site, settings: draft ?? settings }), [site, draft, settings]);
  return (
    <Ctx.Provider value={value}>
      <div className={`car-site look-${site.brand.key}`}>{children}</div>
    </Ctx.Provider>
  );
}

function useCtx() {
  const c = useContext(Ctx);
  if (!c) throw new Error("This component must be inside SiteProvider"); // never guess which business it is
  return c;
}
/** The site this component is on: links, name, logo, and whose data to ask for. */
export const useSite = () => useCtx().site;
/** The business's hours, contact details, socials and announcement. */
export const useSettings = () => useCtx().settings;
