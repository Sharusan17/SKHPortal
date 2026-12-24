"use client";

import { useSite } from "./SiteProvider";

/** The business's logo. Both are light artwork on a see-through ground, for the dark menu bar and footer. */
export default function BrandLogo({ className }: { className?: string }) {
  const { name, logo } = useSite().brand;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={"brand-logo" + (className ? " " + className : "")} src={logo.src} alt={name} width={logo.width} height={logo.height} />
  );
}
