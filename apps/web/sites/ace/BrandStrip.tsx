import Link from "next/link";
import MakeLogo from "@/shared/components/MakeLogo";
import { useSite } from "@/shared/components/SiteProvider";

// Car makes as a strip of logo tiles, sliding sideways in an endless loop. Each opens the stock page for that make,
// or on the Autocare page where `link` says (null leaves that make out).
const MAKES = [
  "Rolls-Royce", "Ferrari", "Lamborghini", "Bentley", "Porsche", "Land Rover", "Mercedes-Benz", "Audi", "BMW",
  "Aston Martin", "McLaren", "Maserati",
  "Volkswagen", "Ford", "Toyota", "Tesla", "Vauxhall", "Honda", "MINI", "Nissan", "Volvo", "Kia", "Peugeot", "Hyundai",
  "Renault", "SEAT", "Mazda", "Citroen", "Skoda", "Fiat", "Suzuki", "MG",
];
const WIDE = ["Land Rover", "Aston Martin", "McLaren"];
const SHOWN: Record<string, string> = { Citroen: "Citroën", Skoda: "Škoda" };

// The shared Land Rover logo sits in a square; here it gets the full width of its tile.
const LandRover = (
  <svg viewBox="0 0 48 24" aria-hidden="true">
    <ellipse cx="24" cy="12" rx="22.5" ry="10.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <text x="24" y="11" textAnchor="middle" fontSize="7" fontWeight="800" fontStyle="italic" fontFamily="Arial, sans-serif" fill="currentColor">LAND</text>
    <text x="24" y="18" textAnchor="middle" fontSize="7" fontWeight="800" fontStyle="italic" fontFamily="Arial, sans-serif" fill="currentColor">ROVER</text>
  </svg>
);

export default function BrandStrip({ label = "Shop by make", link }: {
  label?: string; link?: (make: string) => { href: string; label: string } | null;
}) {
  const site = useSite();
  const stock = (make: string) => ({ href: site.href(`/stock?make=${encodeURIComponent(make)}`), label: `${SHOWN[make] ?? make} in stock` });
  const tiles = MAKES.flatMap((make) => {
    const to = (link ?? stock)(make);
    return to ? [{ make, to }] : [];
  });
  if (!tiles.length) return null;
  // The loop slides along by half its length, so each half must be the same and wider than the screen (9 tiles are).
  const half = Math.ceil(9 / tiles.length), copies = 2 * half;
  return (
    <section className="ph-brands" aria-label={label}>
      <div className="ph-brands-row" style={{ animationDuration: `${half * tiles.length * 5}s` }}>
        {Array.from({ length: copies }, (_, n) => tiles.map((b) => (
          <Link key={b.make + n} prefetch={false} className={"ph-brand" + (n ? " copy" : "")} href={b.to.href} aria-label={b.to.label} title={SHOWN[b.make] ?? b.make}
            aria-hidden={n ? true : undefined} tabIndex={n ? -1 : undefined}>
            <span className={"ph-brand-logo" + (WIDE.includes(b.make) ? " wide" : "")}>
              {b.make === "Land Rover" ? LandRover : <MakeLogo make={b.make} />}
            </span>
          </Link>
        )))}
      </div>
    </section>
  );
}
