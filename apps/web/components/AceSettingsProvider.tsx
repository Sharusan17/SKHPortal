"use client";

import { createContext, useContext } from "react";
import { DEFAULT_SETTINGS, type AceSettings } from "@/lib/ace-settings";

const Ctx = createContext<AceSettings>(DEFAULT_SETTINGS);

/** Gives client components the dealer-kit settings (hours, contact details, socials). */
export function AceSettingsProvider({ value, children }: { value: AceSettings; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAce = () => useContext(Ctx);
