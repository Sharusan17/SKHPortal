"use client";

import Link from "next/link";
import AceLogo from "./AceLogo";
import AceJsonLd from "./AceJsonLd";
import "./ace-footer.css";

import { useAce } from "@/components/AceSettingsProvider";
import { splitHours } from "@/lib/ace-settings";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon } from "./SocialIcons";
const WA_PATH = "M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.54-3.7 8.24-8.24 8.24Zm4.52-6.17c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.8-.78.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.23-.17-.48-.29Z";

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
  const hours = [ace.hoursWeekday, ace.hoursSunday].map(splitHours);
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
            <Link href="/prestige#finance">Finance</Link>
            <Link href="/prestige/valuation">Valuation</Link>
            <Link href="/prestige/after-sale">After sale</Link>
          </nav>

          <div>
            <h3>Opening hours</h3>
            <p className="af-hours">
              {hours.map(([day, time]) => (
                <span key={day} style={{ display: "contents" }}><span>{day}</span><strong>{time}</strong></span>
              ))}
            </p>
            <p className="af-muted">Unit E1 11, 17 Fowler Rd, Ilford, IG6 3UJ · Nationwide delivery</p>
            <Link className="af-strong af-find" href="/prestige#visit">Find the showroom →</Link>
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
