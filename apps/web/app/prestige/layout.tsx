import { getAceSettings } from "@/lib/ace-settings-server";
import { AceSettingsProvider } from "@/components/AceSettingsProvider";
import AceTopBars from "@/components/AceTopBars";

// Every ACE page: settings from the dealer kit (hours, contact details, socials) for all
// components, the announcement bar, and the owner toolbar when signed in to the dealer kit.
export default async function PrestigeLayout({ children }: { children: React.ReactNode }) {
  const settings = await getAceSettings();
  return (
    <AceSettingsProvider value={settings}>
      <AceTopBars />
      {children}
    </AceSettingsProvider>
  );
}
