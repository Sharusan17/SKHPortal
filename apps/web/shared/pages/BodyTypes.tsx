import Link from "next/link";
import { stockQuery, type Vehicle } from "@/shared/lib/cars";
import { useSite } from "@/shared/components/SiteProvider";

// "Shop by body type": one tile per body style with a cartoon drawing of that shape, the number
// for sale, and a link to the stock page filtered by body type. Drawings are our own (no licences).
export const TYPES = ["SUV", "Hatchback", "Saloon", "Convertible", "Coupe", "Estate"] as const;
export type BodyType = (typeof TYPES)[number];

// Side-on cartoon cars facing right, viewBox 0 0 160 76: paint colour, body shape, windows, extras.
const CARS: Record<BodyType, { paint: string; body: string; windows: string[]; tail?: number; under?: JSX.Element; over?: JSX.Element }> = {
  SUV: {
    paint: "#3B6FD8",
    body: "M12 56 L12 36 Q12 30 18 29 L22 12 Q23 9 28 9 L106 9 Q112 9 116 14 L128 28 L144 31 Q150 32 150 38 L150 56 Z",
    windows: ["M28 14 L58 14 L58 27 L24 27 Z", "M62 14 L86 14 L86 27 L62 27 Z", "M90 14 L105 14 Q108 14 110 17 L118 27 L90 27 Z"],
    under: <path d="M34 7 L98 7" stroke="#2A2F36" strokeWidth="2.5" strokeLinecap="round" />, // roof rails
  },
  Hatchback: {
    paint: "#E0413A",
    body: "M24 56 L24 36 Q24 30 28 28 L36 15 Q38 12 43 12 L94 12 Q100 12 104 17 L120 31 L140 34 Q146 35 146 41 L146 56 Z",
    windows: ["M44 17 L68 17 L68 29 L35 29 Z", "M72 17 L93 17 Q96 17 99 20 L108 29 L72 29 Z"],
    tail: 22,
  },
  Saloon: {
    paint: "#8A949C",
    body: "M8 56 L8 42 Q8 37 14 36 L34 34 L50 22 Q53 20 58 20 L96 20 Q101 20 105 24 L118 34 L146 37 Q152 38 152 44 L152 56 Z",
    windows: ["M57 25 L76 25 L76 34 L44 34 Z", "M80 25 L95 25 Q98 25 101 28 L108 34 L80 34 Z"],
  },
  Convertible: {
    paint: "#EEF1F3",
    body: "M8 56 L8 42 Q8 38 14 37 L146 38 Q152 39 152 45 L152 56 Z",
    windows: [],
    under: <path d="M58 38 L58 29 Q58 26 61 26 L68 26 L68 38 Z M78 38 L78 29 Q78 26 81 26 L88 26 L88 38 Z" fill="#2A2F36" />, // seats
    over: <path d="M100 38 L91 24 L95 23 L105 38 Z" fill="#9FD3E6" stroke="#2A2F36" strokeWidth="1.2" />, // windscreen
  },
  Coupe: {
    paint: "#F2C230",
    body: "M8 56 L8 43 Q8 38 14 37 L40 35 L60 23 Q64 21 70 21 L92 21 Q98 21 103 26 L114 35 L146 38 Q152 39 152 45 L152 56 Z",
    windows: ["M66 26 L80 26 L80 35 L50 35 Z", "M84 26 L93 26 Q96 26 99 29 L105 35 L84 35 Z"],
  },
  Estate: {
    paint: "#7C93A8",
    body: "M10 56 L10 40 Q10 34 16 33 L20 18 Q21 15 26 15 L104 15 Q110 15 114 20 L126 32 L146 35 Q152 36 152 42 L152 56 Z",
    windows: ["M26 20 L56 20 L56 31 L22 31 Z", "M60 20 L84 20 L84 31 L60 31 Z", "M88 20 L103 20 Q106 20 108 23 L115 31 L88 31 Z"],
  },
};

function Wheel({ x }: { x: number }) {
  return (
    <g>
      <circle cx={x} cy="57" r="12" fill="#1E2227" />
      <circle cx={x} cy="57" r="6.5" fill="#C9D1D6" />
      <circle cx={x} cy="57" r="2" fill="#5B656D" />
    </g>
  );
}

export function CartoonCar({ type }: { type: BodyType }) {
  const c = CARS[type];
  return (
    <svg className="ph-bt-car" viewBox="0 0 160 76" aria-hidden="true">
      <ellipse cx="80" cy="70" rx="68" ry="4" fill="#000" opacity=".35" />
      {c.under}
      <path d={c.body} fill={c.paint} stroke="#2A2F36" strokeWidth="1.4" strokeLinejoin="round" />
      <path d={`M${(c.tail ?? 9) + 3} 47 L150 47`} stroke="#000" strokeOpacity=".14" strokeWidth="1.2" />
      {c.windows.map((w, i) => <path key={i} d={w} fill="#9FD3E6" stroke="#2A2F36" strokeWidth="1.2" strokeLinejoin="round" />)}
      {c.over}
      <rect x={c.tail ?? 9} y="38" width="4" height="6" rx="1" fill="#D9343A" />
      <ellipse cx="148" cy="43" rx="3" ry="2.2" fill="#FFE28A" />
      <Wheel x={40} />
      <Wheel x={122} />
    </svg>
  );
}

export default function BodyTypes({ vehicles }: { vehicles: Vehicle[] }) {
  const site = useSite();
  const forSale = vehicles.filter((v) => v.status !== "SOLD");
  return (
    <section className="ph-section ph-bt">
      <div className="wrap">
        <h2 className="ph-h2 center">Shop by body type</h2>
        <div className="ph-bt-grid">
          {TYPES.map((t) => {
            const n = forSale.filter((v) => v.body === t).length;
            return (
              <Link key={t} prefetch={false} className="ph-bt-tile" href={site.href("/stock") + stockQuery({ body: t })}>
                <span className="ph-bt-pic"><CartoonCar type={t} /></span>
                <span className="ph-bt-name">{t}</span>
                <span className="ph-bt-link">{n ? `Shop ${n} ${n === 1 ? "car" : "cars"}` : "Ask us for one"}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
