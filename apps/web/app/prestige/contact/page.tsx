import type { Metadata } from "next";
import { aceHref, ACE_SHARE_IMAGE } from "@/lib/site";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import { getAceSettings } from "@/lib/ace-settings-server";
import { ACE_DIRECTIONS, ACE_MAP_EMBED } from "@/lib/ace";
import { WhatsAppIcon } from "@/components/SocialIcons";
import ContactForm from "./ContactForm";
import "../ace-pages.css";
import "./contact.css";

export const metadata: Metadata = {
  title: { absolute: "Contact us | ACE Prestige Motors, Ilford" },
  alternates: { canonical: aceHref("/contact") },
  openGraph: { title: "Contact ACE Prestige Motors | Ilford, Essex", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website", images: [ACE_SHARE_IMAGE] },
  twitter: { card: "summary_large_image" },
  description: "Call, WhatsApp, email or visit ACE Prestige Motors in Ilford, Essex. Opening hours, directions and a quick message form.",
};

const Phone = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
);
const Mail = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
);
const Pin = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
);

export default async function ContactPage() {
  const ace = await getAceSettings();
  // "Unit E1 11, 17 Fowler Rd" / "Ilford, IG6 3UJ"
  const cut = ace.address.indexOf(", Ilford");
  const [line1, line2] = cut > 0 ? [ace.address.slice(0, cut), ace.address.slice(cut + 2)] : [ace.address, ""];
  const cards = [
    { cls: "call", icon: <Phone />, title: "Call us", value: ace.phone, href: ace.tel, cta: "Call now" },
    { cls: "wa", icon: <WhatsAppIcon size={22} />, title: "WhatsApp", value: "Quickest reply", href: ace.whatsapp, cta: "Start a chat", ext: true },
    { cls: "mail", icon: <Mail />, title: "Email", value: <>{ace.email.split("@")[0]}<wbr />@{ace.email.split("@")[1]}</>, href: `mailto:${ace.email}`, cta: "Send an email" },
    { cls: "visit", icon: <Pin />, title: "Visit", value: "Ilford, Essex", href: ACE_DIRECTIONS, cta: "Get directions", ext: true },
  ];

  return (
    <>
      <PrestigeNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Contact us</p>
            <h1>Talk to the team</h1>
            <p>Questions about a car, a part exchange or a viewing? Call, WhatsApp or pop in. We reply during opening hours, usually within the hour.</p>
          </div>
        </section>

        <div className="wrap">
          <div className="ct-cards">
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
              <p className="ct-prefer">Rather talk now? <a href={ace.tel}>Call {ace.phone}</a></p>
            </div>
            <div className="ct-msg-form">
              <ContactForm heading={false} />
            </div>
          </section>

          <section className="ct-visit" aria-labelledby="ct-visit-h">
            <div className="ct-map">
              <iframe title="Map showing ACE Prestige Motors in Ilford" src={ACE_MAP_EMBED} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            </div>
            <div className="ap-card ap-dark ct-info">
              <h2 id="ct-visit-h">Visit the showroom</h2>
              <div>
                <span className="ct-k">Address</span>
                <p>{line1}{line2 && <><br />{line2}</>}</p>
              </div>
              <div>
                <span className="ct-k">Opening hours</span>
                <ul className="ct-hours">
                  {ace.hoursLines.map((h) => <li key={h}>{h}</li>)}
                </ul>
                {ace.closedDates.length > 0 && (
                  <p className="ct-closed">
                    {ace.closedDates.slice(0, 4).map((c) => (
                      <span key={c.date}>Closed {new Date(c.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}{c.note ? ` (${c.note})` : ""}</span>
                    ))}
                  </p>
                )}
              </div>
              <p className="ct-note">Coming to see a particular car? Let us know first and we’ll have it ready for you.</p>
              <a className="ap-btn solid ct-dir" href={ACE_DIRECTIONS} target="_blank" rel="noopener noreferrer">Get directions</a>
            </div>
          </section>

        </div>
      </main>
      <AceFooter />
    </>
  );
}
