"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { inPreview, useSettings, useSite } from "./SiteProvider";
import "./top-bars.css";

type Owner = { name: string; carId: number | null };

/** Announcement bar (set in the dealer kit) and, for someone signed in to the dealer kit in this
 *  browser, the owner toolbar. Signing in only happens on the dealer kit's own page (/admin):
 *  the website just asks the dealer kit whether this browser is signed in. Customers see nothing. */
export default function TopBars() {
  const site = useSite();
  const info = useSettings();
  const pathname = usePathname();
  const [owner, setOwner] = useState<Owner | null>(null);

  useEffect(() => {
    let dead = false;
    // the dealer kit's preview shows the site as customers see it: no owner toolbar
    if (inPreview()) return;
    // the admin lives on SKH's domain, and so does its sign-in: from ACE's domain it can't be asked
    if (site.id === "ace") return;
    (async () => {
      try {
        const me = await fetch("/admin/api/auth/me", { credentials: "same-origin", cache: "no-store" });
        if (!me.ok) return;
        const who = await me.json();
        if (!who?.signed_in || !who?.user) return;
        if (who.site?.business !== site.business) return; // signed in to the other business: a customer here
        let carId: number | null = null;
        // on a car page, find the same car in the dealer kit
        const vid = document.querySelector<HTMLElement>("[data-ace-vehicle]")?.dataset.aceVehicle;
        if (vid) {
          const r = await fetch(`/admin/api/dealer/listings/by-vehicle/${encodeURIComponent(vid)}`, { credentials: "same-origin" });
          if (r.ok) carId = (await r.json())?.car_id ?? null;
        }
        if (!dead) setOwner({ name: who.user.name || who.user.email || "Owner", carId });
      } catch {
        // dealer kit not reachable: no toolbar
      }
    })();
    return () => {
      dead = true;
    };
  }, [pathname, site]);

  const link = info.announcementLink;
  const external = /^https?:\/\//.test(link);

  return (
    <>
      {owner && (
        <div className="aot" role="region" aria-label="Owner toolbar">
          <div className="wrap aot-in">
            <span className="aot-who"><i aria-hidden="true" />Owner view · {owner.name}</span>
            <nav className="aot-links">
              {owner.carId != null && <a href={`/admin/car/${owner.carId}`}>Edit this car</a>}
              <a href="/admin/stock">Stock</a>
              <a href="/admin/website">Website settings</a>
              <a href="/admin" className="aot-main">Dealer kit ›</a>
            </nav>
          </div>
        </div>
      )}
      {info.announcement && (
        <div className={`aan aan-${info.announcementStyle}`} role="status">
          <div className="wrap aan-in">
            {link ? (
              external ? (
                <a href={link} target="_blank" rel="noopener noreferrer">{info.announcement} <span aria-hidden="true">›</span></a>
              ) : (
                <Link href={link}>{info.announcement} <span aria-hidden="true">›</span></Link>
              )
            ) : (
              <span>{info.announcement}</span>
            )}
          </div>
        </div>
      )}
    </>
  );
}
