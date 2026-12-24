import type { Metadata } from "next";
import { pageMeta, pageSite } from "@/shared/lib/page";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import { getSettings } from "@/shared/lib/settings-server";
import { directionsTo, mapOf } from "@/shared/lib/brand";
import { WhatsAppIcon } from "@/shared/components/SocialIcons";
import ContactForm from "@/shared/pages/ContactForm";
import "@/shared/pages/car-pages.css";
import "@/shared/pages/contact.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { name, town, area } = site.brand;
  return pageMeta(site, "/contact", {
    title: `Contact us | ${name}${town ? `, ${town}` : ""}`,
    share: `Contact ${name} | ${area}`,
    description: town
      ? `Call, WhatsApp, email or visit ${name} in ${area}. Opening hours, directions and a quick message form.`
      : `Call or email ${name}. Opening hours and a quick message form.`,
  });
}

const Phone = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
);
const Mail = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
);
const Pin = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
);

export default async function ContactPage({ params }: Props) {
  const site = pageSite(params);
  const { brand } = site;
  const info = await getSettings(site);
  const directions = directionsTo(brand);
  const map = mapOf(brand);
  const cards = [
    { cls: "call", icon: <Phone />, title: "Call us", value: info.phone, href: info.tel, cta: "Call now" },
    ...(info.whatsapp ? [{ cls: "wa", icon: <WhatsAppIcon size={22} />, title: "WhatsApp", value: "Quickest reply", href: info.whatsapp, cta: "Start a chat", ext: true }] : []),
    { cls: "mail", icon: <Mail />, title: "Email", value: <>{info.email.split("@")[0]}<wbr />@{info.email.split("@")[1]}</>, href: `mailto:${info.email}`, cta: "Send an email" },
    ...(directions ? [{ cls: "visit", icon: <Pin />, title: "Visit", value: brand.area, href: directions, cta: "Get directions", ext: true }] : []),
  ];

  return (
    <>
      <CarNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Contact us</p>
            <h1>Talk to the team</h1>
            <p>Questions about a car, a part exchange or a viewing? {info.whatsapp && brand.address ? "Call, WhatsApp or pop in." : "Call, email or send us a message."} We reply during opening hours, usually within the hour.</p>
          </div>
        </section>

        <div className="wrap">
          <div className="ct-cards" style={{ "--n": cards.length } as React.CSSProperties}>
            {cards.map((c) => (
              <a key={c.cls} className={"ct-card " + c.cls} href={c.href} {...(c.ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                <span className="ct-ic">{c.icon}</span>
                <strong>{c.title}</strong>
                <span className="ct-val">{c.value}</span>
                <span className="ct-cta">{c.cta} <i aria-hidden="true">→</i></span>
              </a>
            ))}
          </div>

          <section className="ct-msg" id="message" aria-labelledby="ct-msg-h">
            <div className="ct-msg-intro">
              <p className="ct-msg-k">Message us</p>
              <h2 id="ct-msg-h">Send us a message</h2>
              <p>Tell us what you’re after and we’ll get back to you, usually within the hour during opening times.</p>
              <ul className="ct-tips">
                <li>The car you’re interested in, or the one you’re after</li>
                <li>Your part exchange: reg and mileage</li>
                <li>A good time to call you back</li>
              </ul>
              <p className="ct-prefer">Rather talk now? <a href={info.tel}>Call {info.phone}</a></p>
            </div>
            <div className="ct-msg-form">
              <ContactForm heading={false} />
            </div>
          </section>

          <section className={"ct-visit" + (map ? "" : " solo")} aria-labelledby="ct-visit-h">
            {map && (
              <div className="ct-map">
                <iframe title={`Map showing ${brand.name} in ${brand.town}`} src={map} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
              </div>
            )}
            <div className="ap-card ap-dark ct-info">
              <h2 id="ct-visit-h">{brand.address ? "Visit the showroom" : "When we’re open"}</h2>
              {brand.address && (
                <div>
                  <span className="ct-k">Address</span>
                  <p>{brand.address.lines[0]}<br />{brand.address.lines[1]}</p>
                </div>
              )}
              <div>
                <span className="ct-k">Opening hours</span>
                <ul className="ct-hours">
                  {info.hoursLines.map((h) => <li key={h}>{h}</li>)}
                </ul>
                {info.closedDates.length > 0 && (
                  <p className="ct-closed">
                    {info.closedDates.slice(0, 4).map((c) => (
                      <span key={c.date}>Closed {new Date(c.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}{c.note ? ` (${c.note})` : ""}</span>
                    ))}
                  </p>
                )}
              </div>
              <p className="ct-note">Coming to see a particular car? Let us know first and we’ll have it ready for you.</p>
              {directions && <a className="ap-btn solid ct-dir" href={directions} target="_blank" rel="noopener noreferrer">Get directions</a>}
            </div>
          </section>

        </div>
      </main>
      <CarFooter />
    </>
  );
}
