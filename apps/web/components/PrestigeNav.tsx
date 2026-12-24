"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AceLogo from "@/components/AceLogo";
import FindCarMenu from "@/components/FindCarMenu";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "@/components/SocialIcons";
import "./prestige-nav.css";

import { useAce } from "@/components/AceSettingsProvider";
import { openState } from "@/lib/ace-settings";
import { ACE_DIRECTIONS } from "@/lib/ace";
import { WhatsAppIcon } from "@/components/SocialIcons";
import { aceHref } from "@/lib/site";

const LINKS: { label: string; href: string; match?: string }[] = [
  { label: "Find a car", href: aceHref("/stock"), match: "/stock" },
  { label: "Source a car", href: aceHref("/source-a-car"), match: "/source-a-car" },
  { label: "Finance", href: aceHref("#finance") },
  { label: "Sell your car", href: aceHref("/sell-your-car"), match: "/sell-your-car" },
  { label: "Services", href: aceHref("#services") },
  { label: "Aftersale", href: aceHref("/after-sale"), match: "/after-sale" },
  { label: "Contact", href: aceHref("/contact"), match: "/contact" },
];

const Phone = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
  </svg>
);
const Clock = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
const Pin = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
);

const Mail = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
);

// ACE Prestige Motors menu bar: info strip, logo, links, call and stock buttons, phone menu.
// Dark on every Prestige page. (`dark` is kept for older callers; it has no effect now.)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function PrestigeNav(_props: { dark?: boolean }) {
  const ace = useAce();
  const { phone: PHONE, tel: TEL, facebook: FACEBOOK, instagram: INSTAGRAM, tiktok: TIKTOK } = ace;
  const hours = ace.hoursLines.join(" · ");
  // "Open now · closes 20:00": worked out in the browser (UK time), refreshed every minute
  const [state, setState] = useState<{ open: boolean; text: string } | null>(null);
  useEffect(() => {
    const tick = () => setState(openState(ace));
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  }, [ace]);
  // the ACE pages are at /prestige/... on the SKH site and at /... on ACE's own
  const pathname = (usePathname() ?? "").replace(/^\/prestige(?=\/|$)/, "");
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  // The strip folds away only once the header is pinned to the top and the page has scrolled at
  // least the height it loses when folded (51px) past that point. Folding earlier (with an announcement bar above, the
  // header isn't pinned yet) half-hid the strip and left a gap under the header.
  const markRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = () => {
      const top = markRef.current?.getBoundingClientRect().top ?? -window.scrollY;
      setScrolled(top <= -52); // full header 121px, folded 70px: by now the page sits under the folded header
    };
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    document.body.classList.toggle("pn-menu-open", open); // hides the WhatsApp bubble over the menu
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.body.classList.remove("pn-menu-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => setOpen(false), [pathname]);

  const isActive = (m?: string) => !!m && pathname.startsWith(m);

  return (
    <>
    {/* sticky frame that keeps the header's full height in the page, so the header shrinking on
        scroll never moves the content; the announcement and owner bars above it scroll away normally */}
    <div ref={markRef} aria-hidden="true" />
    <div className={"pn-wrap" + (scrolled ? " pn-wrap-folded" : "")}>
    <header className={"pn" + (scrolled ? " pn-scrolled" : "") + (open ? " pn-open" : "")}>
      <div className="pn-strip">
        <div className="wrap pn-strip-in">
          <span><Clock /> {state ? <><b className={"pn-open" + (state.open ? " on" : "")}>{state.text}</b><span className="pn-hours-full"> · {hours}</span></> : hours}</span>
          <span className="pn-strip-mid"><Pin /> Ilford, Essex · Nationwide delivery</span>
          <span className="pn-strip-right">
            {FACEBOOK && <a className="pn-social" href={FACEBOOK} target="_blank" rel="noopener noreferrer" aria-label="ACE Prestige Motors on Facebook"><FacebookIcon /></a>}
            <a className="pn-social" href={INSTAGRAM} target="_blank" rel="noopener noreferrer" aria-label="ACE Prestige Motors on Instagram"><InstagramIcon /></a>
            {TIKTOK && <a className="pn-social" href={TIKTOK} target="_blank" rel="noopener noreferrer" aria-label="ACE Prestige Motors on TikTok"><TikTokIcon /></a>}
            <a href={TEL}><Phone /> {PHONE}</a>
          </span>
        </div>
      </div>

      <div className="wrap pn-bar">
        <Link className="pn-logo" href={aceHref()} aria-label="ACE Prestige Motors home">
          <AceLogo onDark />
        </Link>

        <nav className="pn-links" aria-label="Main">
          {LINKS.map((l) => {
            const link = (
              <Link key={l.href} href={l.href} className={isActive(l.match) ? "on" : ""} aria-current={isActive(l.match) ? "page" : undefined}>
                {l.label}
              </Link>
            );
            if (l.label === "Find a car") return <FindCarMenu key={l.href} active={isActive(l.match)} />;
            if (l.label !== "Contact") return link;
            // Contact: hover or focus shows the details; a click goes to the Contact page
            return (
              <div className="pn-dd" key={l.href}>
                {link}
                <div className="pn-panel" role="group" aria-label="Contact details">
                  <div className="pn-panel-top">
                    <span className="pn-panel-k">ACE Prestige Motors</span>
                    <p className="pn-panel-addr"><Pin /> {ace.address}</p>
                    <p className="pn-panel-hours"><Clock /> {state ? <b className={"pn-open" + (state.open ? " on" : "")}>{state.text}</b> : null}</p>
                    <ul className="pn-panel-list">
                      {ace.hoursLines.map((h) => <li key={h}>{h}</li>)}
                    </ul>
                  </div>
                  <div className="pn-panel-btns">
                    <a href={TEL}><Phone /> Call</a>
                    <a href={ace.whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={16} /> WhatsApp</a>
                    <a href={`mailto:${ace.email}`}><Mail /> Email</a>
                    <a href={ACE_DIRECTIONS} target="_blank" rel="noopener noreferrer"><Pin /> Directions</a>
                  </div>
                  <Link className="pn-panel-more" href={aceHref("/contact")}>Contact page and map <span aria-hidden="true">→</span></Link>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="pn-actions">
          <a className="pn-call" href={TEL} aria-label={`Call ${PHONE}`}>
            <span className="pn-call-icon"><Phone /></span>
            <span className="pn-call-txt"><small>Call us</small>{PHONE}</span>
          </a>
          <Link className="pn-cta" href={aceHref("/stock")}>View stock</Link>
          <button
            className="pn-toggle"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="pn-menu"
            onClick={() => setOpen((o) => !o)}
          >
            <span /><span /><span />
          </button>
        </div>
      </div>

      <div id="pn-menu" className="pn-menu" hidden={!open}>
        <nav className="wrap pn-menu-in" aria-label="Menu">
          {LINKS.map((l, i) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} style={{ animationDelay: `${i * 40}ms` }} className={isActive(l.match) ? "on" : ""}>
              {l.label}<i aria-hidden="true">›</i>
            </Link>
          ))}
          <div className="pn-menu-cta">
            <a className="pn-cta big" href={TEL}><Phone /> Call {PHONE}</a>
            <Link className="pn-ghost" href={aceHref("/stock")} onClick={() => setOpen(false)}>View all stock</Link>
          </div>
          <div className="pn-menu-social">
            {FACEBOOK && <a href={FACEBOOK} target="_blank" rel="noopener noreferrer"><FacebookIcon size={18} /> Facebook</a>}
            <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer"><InstagramIcon size={18} /> Instagram</a>
            {TIKTOK && <a href={TIKTOK} target="_blank" rel="noopener noreferrer"><TikTokIcon size={18} /> TikTok</a>}
          </div>
          <p className="pn-menu-note">{hours} · Ilford</p>
        </nav>
      </div>
    </header>
    </div>
    </>
  );
}
