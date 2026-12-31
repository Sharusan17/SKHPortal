import { Calendar, CarFront, Fuel, Gauge } from "lucide-react";
import { fmtMiles, type Vehicle } from "@/shared/lib/cars";

const line = { size: 16, strokeWidth: 2, "aria-hidden": true } as const;

// a manual gear gate, drawn to match the lucide icons beside it
const Gears = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="5" cy="5" r="2" /><circle cx="12" cy="5" r="2" /><circle cx="19" cy="5" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="12" cy="19" r="2" />
    <path d="M5 7v10M12 7v10M19 7v5H5" />
  </svg>
);

/** Year, miles, fuel and gearbox (and body, on the car's own page), each said once with a small icon. */
export default function CarFacts({ car, body = false }: { car: Vehicle; body?: boolean }) {
  const facts = [
    [<Calendar key="i" {...line} />, car.year],
    [<Gauge key="i" {...line} />, body ? `${car.mileage.toLocaleString("en-GB")} miles` : fmtMiles(car.mileage)],
    [<Fuel key="i" {...line} />, car.fuel],
    [<Gears key="i" />, car.gearbox],
    ...(body ? [[<CarFront key="i" {...line} />, car.body] as const] : []),
  ] as const;
  return <ul className="cf">{facts.map(([icon, text], n) => text ? <li key={n}>{icon}{text}</li> : null)}</ul>;
}

/** The make, only when the car's name doesn't already say it. */
export const makeLine = (car: Pick<Vehicle, "name" | "brand">) =>
  car.brand && !car.name.toLowerCase().includes(car.brand.toLowerCase()) ? car.brand : "";
