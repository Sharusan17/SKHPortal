import Link from "next/link";
import PrestigeNav from "./PrestigeNav";
import AceFooter from "./AceFooter";
import { getAceSettings } from "@/lib/ace-settings-server";
import "@/app/prestige/prestige.css";
import "@/app/prestige/ace-pages.css";
import { aceHref } from "@/lib/site";

// The "page not found" page: a dead link or a sold car's old address still leads somewhere useful.
export default async function AceNotFound({ car = false }: { car?: boolean }) {
  const ace = await getAceSettings();
  const { phone: ACE_PHONE, tel: ACE_TEL, whatsapp: ACE_WHATSAPP } = ace;
  return (
    <>
      <PrestigeNav />
      <main className="ap">
        <section className="ap-hero ap-404">
          <div className="wrap">
            <p className="ap-kicker">Error 404</p>
            <h1>{car ? "This car has driven off" : "We can’t find that page"}</h1>
            <p>
              {car
                ? "It may have been sold or taken off the website. Have a look at what’s in stock now, or tell us what you’re after and we’ll find one like it."
                : "The link may be old or mistyped. Try our stock, or get in touch and we’ll help."}
            </p>
            <div className="ap-404-links">
              <Link className="ap-404-btn solid" href={aceHref("/stock")}>Browse our stock</Link>
              <Link className="ap-404-btn" href={aceHref()}>ACE home</Link>
              <Link className="ap-404-btn" href={aceHref("/sell-your-car")}>Sell your car</Link>
            </div>
            <p className="ap-404-contact">
              Need a hand? Call <a href={ACE_TEL}>{ACE_PHONE}</a> or <a href={ACE_WHATSAPP} target="_blank" rel="noopener noreferrer">message us on WhatsApp</a>.
            </p>
          </div>
        </section>
      </main>
      <AceFooter />
    </>
  );
}
