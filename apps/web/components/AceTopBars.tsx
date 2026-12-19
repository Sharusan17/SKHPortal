"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { inPreview, useAce } from "./AceSettingsProvider";
import "./ace-topbars.css";

type Owner = { name: string; carId: number | null };

/** Announcement bar (set in the dealer kit) and, for someone signed in to the dealer kit in this
 *  browser, the owner toolbar. Signing in only happens on the dealer kit's own page (/admin):
 *  the website just asks the dealer kit whether this browser is signed in. Customers see nothing. */
export default function AceTopBars() {
  const ace = useAce();
  const pathname = usePathname();
  const [owner, setOwner] = useState<Owner | null>(null);

  useEffect(() => {
    let dead = false;
    // the dealer kit's preview shows the site as customers see it: no owner toolbar
    if (inPreview()) return;
    (async () => {
      try {
        const me = await fetch("/admin/api/auth/me", { credentials: "same-origin", cache: "no-store" });
        if (!me.ok) return;
        const who = await me.json();
        if (!who?.signed_in || !who?.user) return;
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
  }, [pathname]);

  // The menu bar is fixed to the top of the window. These bars sit above it in the page, so the menu
  // starts below them and slides up to the top as they scroll away (--ace-bars: what's still showing).
  const barsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barsRef.current;
    const root = document.documentElement;
    if (!el) return;
    const update = () => root.style.setProperty("--ace-bars", `${Math.max(0, el.offsetHeight - window.scrollY)}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", update);
      root.style.setProperty("--ace-bars", "0px");
    };
  }, []);

  const link = ace.announcementLink;
  const external = /^https?:\/\//.test(link);

  return (
    <div ref={barsRef} className="ace-bars">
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
      {ace.announcement && (
        <div className={`aan aan-${ace.announcementStyle}`} role="status">
          <div className="wrap aan-in">
            {link ? (
              external ? (
                <a href={link} target="_blank" rel="noopener noreferrer">{ace.announcement} <span aria-hidden="true">›</span></a>
              ) : (
                <Link href={link}>{ace.announcement} <span aria-hidden="true">›</span></Link>
              )
            ) : (
              <span>{ace.announcement}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
