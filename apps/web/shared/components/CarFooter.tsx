"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandLogo from "./BrandLogo";
import DealerJsonLd from "./DealerJsonLd";
import { Lockup } from "@/sites/ace/autocare/Lockup";
import "./car-footer.css";

import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { splitHours } from "@/shared/lib/settings";
import { pageWithin } from "@/shared/lib/site";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon, WA_PATH } from "./SocialIcons";

export function WaIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d={WA_PATH} />
    </svg>
  );
}

// Footer for the car pages (dark, in the business's colour). SKH's group pages use sites/skh/SiteFooter.
export default function CarFooter() {
  const year = new Date().getFullYear();
  const site = useSite();
  const info = useSettings();
  const { phone: PHONE, tel: TEL, whatsapp: WHATSAPP, email: EMAIL } = info;
  const { brand } = site;
  const autocare = brand.key === "ace" && (info.autocare || site.preview) && pageWithin(usePathname() ?? "").startsWith("/autocare");
  const socials = [
    { href: info.tiktok, label: "TikTok", icon: <TikTokIcon size={18} /> },
    { href: info.facebook, label: "Facebook", icon: <FacebookIcon size={18} /> },
    { href: info.youtube, label: "YouTube", icon: <YouTubeIcon size={20} /> },
    { href: info.instagram, label: "Instagram", icon: <InstagramIcon size={18} /> },
  ].filter((x) => x.href);
  const hours = info.hoursLines.map(splitHours);
  return (
    <footer className={"af" + (autocare ? " af-autocare" : "")}>
      <DealerJsonLd site={site} settings={info} />
      <div className="wrap">
        <div className="af-cta" id="contact-box">
          <div>
            <span className="af-kicker">Contact us</span>
            <h2>{autocare ? "Not sure what it needs? Send us a photo." : "Questions about a car? Message us."}</h2>
            <p>{info.whatsapp && "WhatsApp is quickest. "}{autocare ? "Show us the car or the damage and we’ll reply during opening hours." : "Send us the car you’re after, your part exchange or any question and we’ll reply during opening hours."}</p>
          </div>
          <div className="af-cta-btns">
            {info.whatsapp && <a className="af-btn wa" href={WHATSAPP} target="_blank" rel="noopener noreferrer">
              <WaIcon size={20} />
              WhatsApp us
            </a>}
            <a className="af-btn outline" href={TEL}>Call {PHONE}</a>
            <a className="af-btn outline" href={`mailto:${EMAIL}`}>Email us</a>
          </div>
        </div>

        <div className="af-grid">
          <div className="af-brand">
            <Link href={site.href(autocare ? "/autocare" : "")} aria-label={autocare ? "ACE Autocare" : `${brand.name} home`}>
              {autocare ? <Lockup className="af-logo" /> : <BrandLogo className="af-logo" />}
            </Link>
            <p>Hand-picked prestige cars, 120-point inspected and {brand.town ? `prepared at our ${brand.town} showroom` : "prepared before you collect"}.</p>
            <div className="af-social">
              {socials.map((x) => (
                <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label}>{x.icon}</a>
              ))}
            </div>
          </div>

          <nav aria-label="Cars">
            <h3>Cars</h3>
            <Link href={site.href("/stock")}>Find a car</Link>
            <Link href={site.href("/source-a-car")}>Source a car</Link>
            <Link href={site.href("#finance")}>Finance</Link>
            <Link href={site.href("/sell-your-car")}>Sell your car</Link>
            {info.autocare && <Link href={site.href("/autocare")}>Autocare</Link>}
            <Link href={site.href("/after-sale")}>Aftersale</Link>
            <Link href={site.href("/contact")}>Contact</Link>
          </nav>

          <div>
            <h3>Opening hours</h3>
            <p className="af-hours">
              {hours.map(([day, time]) => (
                <span key={day} style={{ display: "contents" }}><span>{day}</span><strong>{time}</strong></span>
              ))}
            </p>
            <p className="af-muted">{brand.address?.text ?? brand.area} · Nationwide delivery</p>
            <Link className="af-strong af-find" href={site.href("/contact")}>{brand.address ? "Find the showroom" : "Contact us"} →</Link>
          </div>

          <div>
            <h3>Get in touch</h3>
            <a className="af-phone" href={TEL}>{PHONE}</a>
            {/* break only after the @ on narrow screens, never mid-word */}
            <a className="af-strong af-email" href={`mailto:${EMAIL}`}>{EMAIL.split("@")[0]}<wbr />@{EMAIL.split("@")[1]}</a>
          </div>
        </div>

        <div className="af-legal">
          <span>© {year} {brand.name}.</span>
          <span>Finance figures shown are illustrative only and not a financial promotion.</span>
        </div>
      </div>
      {/* floating contact button, bottom right on every car page */}
      {info.whatsapp && <a className="af-float" href={WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp">
        <WaIcon size={22} />
        <span>Chat with us</span>
      </a>}
    </footer>
  );
}
