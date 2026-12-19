"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { DEFAULT_SETTINGS, toSettings, type AceSettings } from "@/lib/ace-settings";

const Ctx = createContext<AceSettings>(DEFAULT_SETTINGS);

/** True when the page is shown inside the dealer kit's Website preview (a frame on the same site). */
export function inPreview(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top && window.parent.location.origin === window.location.origin;
  } catch {
    return false; // framed by another site: not our preview
  }
}

/** Gives client components the dealer-kit settings (hours, contact details, socials).
 *  Inside the dealer kit's preview, the kit sends its unsaved changes and they show straight away. */
export function AceSettingsProvider({ value, children }: { value: AceSettings; children: React.ReactNode }) {
  const [draft, setDraft] = useState<AceSettings | null>(null);
  useEffect(() => {
    if (!inPreview()) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (e.data?.type === "ace-preview" && e.data.settings && typeof e.data.settings === "object") {
        setDraft(toSettings(e.data.settings));
      }
    };
    window.addEventListener("message", on);
    window.parent.postMessage({ type: "ace-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", on);
  }, []);
  return <Ctx.Provider value={draft ?? value}>{children}</Ctx.Provider>;
}

export const useAce = () => useContext(Ctx);
