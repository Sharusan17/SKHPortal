import type { Metadata } from "next";
import { pageMeta, pageSite } from "@/shared/lib/page";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import { getSettings } from "@/shared/lib/settings-server";
import AfterSaleForm from "@/shared/pages/AfterSaleForm";
import "@/shared/pages/car-pages.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { name, town } = site.brand;
  return pageMeta(site, "/after-sale", {
    title: `Aftersale: warranty, servicing and MOT | ${name}`,
    share: `Aftersale: warranty, servicing and help | ${name}`,
    description: `Bought a car from ${name}? Warranty, servicing and MOT, and help with your car from our ${town ? `${town} ` : ""}team.`,
  });
}

const Shield = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>
);
const Wrench = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z" /></svg>
);
const Chat = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
);

export default async function AfterSalePage({ params }: Props) {
  const site = pageSite(params);
  const { email, phone, tel, whatsapp } = await getSettings(site);
  return (
    <>
      <CarNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Aftersale</p>
            <h1>We’re here after you drive away</h1>
            <p>Your relationship with {site.brand.short} doesn’t end at handover. Warranty, servicing and MOT, and a direct line to the team who sold you the car.</p>
          </div>
        </section>

        <div className="wrap">
          <div className="ap-tiles">
            <article className="ap-tile" id="warranty">
              <span className="ic"><Shield /></span>
              <h2>Warranty</h2>
              {/* Warranty terms: the length and cover are set per car. Update this text if a standard warranty applies. */}
              <p>Every car leaves with a warranty. The length and what it covers are on your invoice and warranty booklet. Extended cover is available on most cars; just ask.</p>
              <ul>
                <li>Keep your invoice and booklet with the car.</li>
                <li>Tell us straight away if something goes wrong.</li>
                <li>Don’t book repairs elsewhere before talking to us.</li>
              </ul>
              <a className="ap-btn outline" href="#help">Make a warranty claim</a>
            </article>

            <article className="ap-tile" id="servicing">
              <span className="ic"><Wrench /></span>
              <h2>Servicing and MOT</h2>
              <p>Keep your car’s service history up to date and its MOT on time. We can book servicing, MOTs and repairs for cars bought from us.</p>
              <ul>
                <li>Manufacturer-schedule servicing</li>
                <li>MOT testing and reminders</li>
                <li>Tyres, brakes and diagnostics</li>
              </ul>
              <a className="ap-btn outline" href="#help">Book a service or MOT</a>
            </article>

            <article className="ap-tile" id="contact-team">
              <span className="ic"><Chat /></span>
              <h2>Talk to the team</h2>
              <p>Question about your car, the paperwork or your finance? Message us and the person who sold you the car will get back to you.</p>
              <div className="ap-contact">
                {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp {phone}</a>}
                <a href={tel}>Call {phone}</a>
                <a href={`mailto:${email}`}>{email}</a>
              </div>
            </article>
          </div>

          <div className="ap-body ap-section" id="help" style={{ marginTop: 24 }}>
            <AfterSaleForm />
            <aside className="ap-side">
              <div className="ap-card ap-dark">
                <h2>What to have ready</h2>
                <ol className="ap-steps">
                  <li><b>1</b>Your registration and roughly when you bought the car.</li>
                  <li><b>2</b>What’s happening, when it started, and any warning lights.</li>
                  <li><b>3</b>Photos or a short video help.{whatsapp && " Send them on WhatsApp."}</li>
                </ol>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <CarFooter />
    </>
  );
}
