import type { Metadata } from "next";
import { Schibsted_Grotesk, Hanken_Grotesk, Saira_Condensed } from "next/font/google";
import "./globals.css";
import { ACE_SHARE_IMAGE, BUSINESS, SITE_URL } from "@/lib/site";

const display = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-display-next",
  display: "swap",
});

const body = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-body-next",
  display: "swap",
});

const logo = Saira_Condensed({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-logo-next",
  display: "swap",
});

const ACE_METADATA: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "ACE Prestige Motors | Prestige used cars in Ilford, Essex", template: "%s | ACE Prestige Motors" },
  description: "Hand-picked used cars, fully inspected and detailed before you collect.",
  openGraph: { title: "ACE Prestige Motors", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website", images: [ACE_SHARE_IMAGE] },
  icons: { icon: "/prestige/icon.png", apple: "/prestige/apple-icon.png" },
};

const SKH_METADATA: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "SKH Inc | Your car, sorted. Under one roof.",
    template: "%s · SKH Inc",
  },
  description:
    "SKH Inc is a Lancashire automotive group with seven specialist divisions, from the showroom floor to finance, servicing and beyond.",
  openGraph: {
    title: "SKH Inc | Your car, sorted. Under one roof.",
    description:
      "One group, seven specialist divisions: prestige used cars, finance, detailing, mechanic, rental, recovery and custom.",
    type: "website",
    locale: "en_GB",
    siteName: "SKH Inc",
  },
};

export const metadata = BUSINESS === "ace" ? ACE_METADATA : SKH_METADATA;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${logo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
