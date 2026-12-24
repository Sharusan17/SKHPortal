import Link from "next/link";
import { ACE_ADDRESS } from "@/lib/ace";
import { useAce } from "@/components/AceSettingsProvider";
import { InstagramIcon } from "@/components/SocialIcons";
import type { Vehicle } from "@/lib/cars";
import { photoProps } from "@/lib/photo";
import { aceHref } from "@/lib/site";

/* ---------- welcome ---------- */
// The group photo comes from public/prestige/showroom.jpg (the editor's picture of the cars
// together). Until that file exists, a collage of car photos from stock fills the frame.
export function Welcome({ groupPhoto, vehicles }: { groupPhoto: string | null; vehicles: Vehicle[] }) {
  const collage = vehicles.filter((v) => v.images.length > 0).slice(0, 4);
  return (
    <section className="ph-section ph-welcome" id="about">
      <div className="wrap ph-welcome-in">
        <div className="ph-welcome-copy">
          <p className="ph-eyebrow">Welcome</p>
          <h2 className="ph-h2">Welcome to ACE Prestige Motors</h2>
          <p>
            We’re an independent prestige car dealer in Ilford. Every car we sell is hand-picked, 120-point
            inspected and detailed before you collect, so it’s right the day you drive it home.
          </p>
          <p>
            Buy outright or on finance, part exchange your current car, or sell it to us. Reserve any car online
            for £99, fully refundable, and we deliver nationwide.
          </p>
          <div className="ph-welcome-cta">
            <Link className="ph-solid" href={aceHref("/stock")}>View our stock</Link>
            <Link className="ph-outline" href={aceHref("/sell-your-car")}>Sell your car</Link>
          </div>
        </div>
        <div className={"ph-welcome-pic" + (groupPhoto ? "" : " collage")}>
          {groupPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={groupPhoto} alt="ACE Prestige Motors cars together at the showroom" />
          ) : collage.length > 0 ? (
            collage.map((v) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={v.id} {...photoProps(v.images[0].url, "(max-width: 900px) 50vw, 25vw", [400, 800])} alt={v.images[0].alt ?? v.name} loading="lazy" decoding="async" />
            ))
          ) : (
            <div className="ph-welcome-empty" aria-hidden="true">ACE</div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- showroom map + Instagram ---------- */
export function Visit() {
  const ace = useAce();
  const { phone: ACE_PHONE, tel: ACE_TEL, instagram: INSTAGRAM } = ace;
  const hours = ace.hoursLines;
  const q = encodeURIComponent(`ACE Prestige Motors, ${ACE_ADDRESS}`);
  return (
    <section className="ph-section ph-visit" id="visit">
      <div className="wrap">
        <h2 className="ph-h2 center">Visit our showroom</h2>
        <div className="ph-visit-grid">
          <div className="ph-map">
            <iframe
              title="Map showing ACE Prestige Motors in Ilford"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(ACE_ADDRESS)}&z=15&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <div className="ph-visit-info">
            <div>
              <h3>Address</h3>
              <p>Unit E1 11, 17 Fowler Rd<br />Ilford, IG6 3UJ</p>
            </div>
            <div>
              <h3>Opening hours</h3>
              <p>{hours.map((h, i) => <span key={h}>{i > 0 && <br />}{h}</span>)}</p>
              {ace.closedDates.length > 0 && (
                <p className="ph-closures">
                  {ace.closedDates.slice(0, 4).map((c) => (
                    <span key={c.date}>Closed {new Date(c.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}{c.note ? ` (${c.note})` : ""}</span>
                  ))}
                </p>
              )}
            </div>
            <div className="ph-visit-btns">
              <a className="ph-solid" href={`https://www.google.com/maps/dir/?api=1&destination=${q}`} target="_blank" rel="noopener noreferrer">Get directions</a>
              <a className="ph-outline" href={ACE_TEL}>Call {ACE_PHONE}</a>
            </div>
            <a className="ph-insta" href={INSTAGRAM} target="_blank" rel="noopener noreferrer">
              <span className="ph-insta-ic"><InstagramIcon size={22} /></span>
              <span><strong>Follow us on Instagram</strong>ACE Prestige Motors</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
