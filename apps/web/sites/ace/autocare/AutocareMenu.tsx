"use client";

import { useState } from "react";
import Link from "next/link";
import { useSite } from "@/shared/components/SiteProvider";
import { bookPath, pagePath } from "./data";
import { useOffered } from "./parts";

/** "Autocare" in the menu bar: a click opens its page, hover or keyboard focus shows what's inside. */
export default function AutocareMenu({ children }: { children: React.ReactNode }) {
  const site = useSite();
  const { pages } = useOffered();
  const [shut, setShut] = useState(false); // closes the panel after a click until the pointer leaves
  const close = () => {
    setShut(true);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <div className={`pn-dd${shut ? " shut" : ""}`} onMouseLeave={() => setShut(false)}>
      {children}
      <div className="ac-mega" role="group" aria-label="Autocare" onClick={close}>
        {pages.map((p) => <Link key={p.slug} prefetch={false} href={site.href(pagePath(p.slug))}>{p.name}</Link>)}
        <Link prefetch={false} href={site.href(pagePath("services"))}>Every service</Link>
        <Link prefetch={false} className="big" href={site.href(bookPath())}>Book your car in <span aria-hidden="true">→</span></Link>
      </div>
    </div>
  );
}
