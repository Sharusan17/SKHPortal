import type { Metadata } from "next";
import AceNotFound from "@/components/AceNotFound";

export const metadata: Metadata = { title: { absolute: "Page not found | ACE Prestige Motors" }, robots: { index: false } };

export default function NotFound() {
  return <AceNotFound />;
}
