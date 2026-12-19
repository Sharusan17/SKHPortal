import type { Metadata } from "next";
import AceNotFound from "@/components/AceNotFound";
import { AceSettingsProvider } from "@/components/AceSettingsProvider";
import AceTopBars from "@/components/AceTopBars";
import { getAceSettings } from "@/lib/ace-settings-server";

export const metadata: Metadata = { title: { absolute: "Page not found | ACE Prestige Motors" }, robots: { index: false } };

// Outside /prestige there is no ACE layout, so this page brings its own settings and bars.
export default async function NotFound() {
  return (
    <AceSettingsProvider value={await getAceSettings()}>
      <AceTopBars />
      <AceNotFound />
    </AceSettingsProvider>
  );
}
