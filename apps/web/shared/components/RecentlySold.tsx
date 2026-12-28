"use client";

import Link from "next/link";
import ComingSoon from "@/shared/components/ComingSoon";
import { useSite } from "@/shared/components/SiteProvider";
import { fmtMiles, type Vehicle } from "@/shared/lib/cars";
import { photoProps } from "@/shared/lib/photo";
import "./sold.css";

const MOST = 8;

/** A row of sold cars, newest first, with no prices. Nothing at all when none have been sold.
 *  `onAll` shows them on the page it's on (the stock page); otherwise the button goes to the stock page. */
export default function RecentlySold({ cars, onAll }: { cars: Vehicle[]; onAll?: () => void }) {
  const site = useSite();
  const sold = cars.filter((c) => c.status === "SOLD").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!sold.length) return null;
  return (
    <div className="rs">
      <div className="rs-head">
        <h2>Recently sold</h2>
        {onAll
          ? <button type="button" className="rs-all" onClick={onAll}>See all sold cars</button>
          : <Link className="rs-all" href={site.href("/stock?sold=1")}>See all sold cars</Link>}
      </div>
      <ul className="rs-row" tabIndex={0} aria-label="Recently sold cars">
        {sold.slice(0, MOST).map((c) => (
          <li key={c.id}>
            <Link href={site.href(`/stock/${c.slug}`)} className="rs-card">
              <span className="rs-photo">
                {c.images[0]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img {...photoProps(c.images[0].url, "(max-width: 620px) 70vw, 300px", [480, 800])} alt={c.images[0].alt ?? c.name} loading="lazy" decoding="async" />
                  : <ComingSoon car={c} />}
                <span className="sold-banner">Sold</span>
              </span>
              <strong>{c.name}</strong>
              <span className="rs-spec">{c.year} · {fmtMiles(c.mileage)} · {c.fuel}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
