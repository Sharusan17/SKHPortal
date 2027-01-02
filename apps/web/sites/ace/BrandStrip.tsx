import Link from "next/link";
import { siAudi, siBentley, siBmw, siFerrari, siLamborghini, siPorsche, siRollsroyce } from "simple-icons";
import { useSite } from "@/shared/components/SiteProvider";

// Prestige makes as a strip of logo tiles, sliding sideways in an endless loop. Each opens the stock page for that make, or on the Autocare page
// its own care page (`link`; null leaves that make out).
// Logos come from simple-icons. It has no Mercedes-Benz or Land Rover mark, so those two are drawn here.
type Brand = { make: string; path?: string; draw?: JSX.Element };

const Mercedes = (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10.6" />
    <path fill="currentColor" stroke="none" d="M12 2.3 13.1 11.3 20.4 16.9 12 13.3 3.6 16.9 10.9 11.3Z" />
  </svg>
);
const LandRover = (
  <svg viewBox="0 0 48 24" aria-hidden="true">
    <ellipse cx="24" cy="12" rx="22.5" ry="10.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <text x="24" y="11" textAnchor="middle" fontSize="7" fontWeight="800" fontStyle="italic" fontFamily="Arial, sans-serif" fill="currentColor">LAND</text>
    <text x="24" y="18" textAnchor="middle" fontSize="7" fontWeight="800" fontStyle="italic" fontFamily="Arial, sans-serif" fill="currentColor">ROVER</text>
  </svg>
);

const BRANDS: Brand[] = [
  { make: "Rolls-Royce", path: siRollsroyce.path },
  { make: "Ferrari", path: siFerrari.path },
  { make: "Lamborghini", path: siLamborghini.path },
  { make: "Bentley", path: siBentley.path },
  { make: "Porsche", path: siPorsche.path },
  { make: "Land Rover", draw: LandRover },
  { make: "Mercedes-Benz", draw: Mercedes },
  { make: "Audi", path: siAudi.path },
  { make: "BMW", path: siBmw.path },
];

export default function BrandStrip({ label = "Shop by make", link }: {
  label?: string; link?: (make: string) => { href: string; label: string } | null;
}) {
  const site = useSite();
  const stock = (make: string) => ({ href: site.href(`/stock?make=${encodeURIComponent(make)}`), label: `${make} in stock` });
  const tiles = BRANDS.flatMap((b) => {
    const to = (link ?? stock)(b.make);
    return to ? [{ ...b, to }] : [];
  });
  if (!tiles.length) return null;
  // The loop slides along by half its length, so each half must be the same and wider than the screen (9 tiles are).
  const copies = 2 * Math.ceil(BRANDS.length / tiles.length);
  return (
    <section className="ph-brands" aria-label={label}>
      <div className="ph-brands-row">
        {Array.from({ length: copies }, (_, n) => tiles.map((b) => (
          <Link key={b.make + n} prefetch={false} className={"ph-brand" + (n ? " copy" : "")} href={b.to.href} aria-label={b.to.label} title={b.make}
            aria-hidden={n ? true : undefined} tabIndex={n ? -1 : undefined}>
            <span className={"ph-brand-logo" + (b.make === "Land Rover" ? " wide" : "")}>
              {b.draw ?? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={b.path} /></svg>
              )}
            </span>
          </Link>
        )))}
      </div>
    </section>
  );
}
