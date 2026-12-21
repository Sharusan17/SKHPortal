"use client";

import Link from "next/link";
import AceLogo from "./AceLogo";
import AceJsonLd from "./AceJsonLd";
import "./ace-footer.css";

import { useAce } from "@/components/AceSettingsProvider";
import { splitHours } from "@/lib/ace-settings";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon, WA_PATH } from "./SocialIcons";

export function WaIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d={WA_PATH} />
    </svg>
  );
}

// Footer for the ACE Prestige Motors pages (dark, cyan accents). SKH Inc pages use SiteFooter.
export default function AceFooter() {
  const year = new Date().getFullYear();
  const ace = useAce();
  const { phone: PHONE, tel: TEL, whatsapp: WHATSAPP, email: ACE_EMAIL } = ace;
  const socials = [
    { href: ace.tiktok, label: "TikTok", icon: <TikTokIcon size={18} /> },
    { href: ace.facebook, label: "Facebook", icon: <FacebookIcon size={18} /> },
    { href: ace.youtube, label: "YouTube", icon: <YouTubeIcon size={20} /> },
    { href: ace.instagram, label: "Instagram", icon: <InstagramIcon size={18} /> },
  ].filter((x) => x.href);
  const hours = ace.hoursLines.map(splitHours);
  return (
    <footer className="af">
      <AceJsonLd settings={ace} />
      <div className="wrap">
        <div className="af-cta" id="contact-box">
          <div>
            <span className="af-kicker">Contact us</span>
            <h2>Questions about a car? Message us.</h2>
            <p>WhatsApp is quickest. Send us the car you’re after, your part exchange or any question and we’ll reply during opening hours.</p>
          </div>
          <div className="af-cta-btns">
            <a className="af-btn wa" href={WHATSAPP} target="_blank" rel="noopener noreferrer">
              <WaIcon size={20} />
              WhatsApp us
            </a>
            <a className="af-btn outline" href={TEL}>Call {PHONE}</a>
            <a className="af-btn outline" href={`mailto:${ACE_EMAIL}`}>Email us</a>
          </div>
        </div>

        <div className="af-grid">
          <div className="af-brand">
            <Link href="/prestige" aria-label="ACE Prestige Motors home">
              <AceLogo onDark className="af-logo" />
            </Link>
            <p>Hand-picked prestige cars, 120-point inspected and prepared at our Ilford showroom.</p>
            <div className="af-social">
              {socials.map((x) => (
                <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label}>{x.icon}</a>
              ))}
            </div>
          </div>

          <nav aria-label="Cars">
            <h3>Cars</h3>
            <Link href="/prestige/stock">Find a car</Link>
            <Link href="/prestige/stock?sold=1">Recently sold</Link>
            <Link href="/prestige/source-a-car">Source a car</Link>
            <Link href="/prestige#finance">Finance</Link>
            <Link href="/prestige/sell-your-car">Sell your car</Link>
            <Link href="/prestige/after-sale">Aftersale</Link>
            <Link href="/prestige/contact">Contact</Link>
          </nav>

          <div>
            <h3>Opening hours</h3>
            <p className="af-hours">
              {hours.map(([day, time]) => (
                <span key={day} style={{ display: "contents" }}><span>{day}</span><strong>{time}</strong></span>
              ))}
            </p>
            <p className="af-muted">Unit E1 11, 17 Fowler Rd, Ilford, IG6 3UJ · Nationwide delivery</p>
            <Link className="af-strong af-find" href="/prestige/contact">Find the showroom →</Link>
          </div>

          <div>
            <h3>Get in touch</h3>
            <a className="af-phone" href={TEL}>{PHONE}</a>
            {/* break only after the @ on narrow screens, never mid-word */}
            <a className="af-strong af-email" href={`mailto:${ACE_EMAIL}`}>{ACE_EMAIL.split("@")[0]}<wbr />@{ACE_EMAIL.split("@")[1]}</a>
          </div>
        </div>

        <div className="af-legal">
          <span>© {year} ACE Prestige Motors. Part of <Link href="/">SKH Inc</Link>.</span>
          <span>Finance figures shown are illustrative only and not a financial promotion.</span>
        </div>
      </div>
      {/* floating contact button, bottom right on every ACE page */}
      <a className="af-float" href={WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp">
        <WaIcon size={22} />
        <span>Chat with us</span>
      </a>
    </footer>
  );
}
