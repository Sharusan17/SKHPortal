// The car page's Specification tab: everything known about the car, under headings. Blank ones are left out.
import { fmt, fmtMiles, type Vehicle } from "@/shared/lib/cars";

type Row = [label: string, value: string | number];
const DRIVE: [RegExp, string][] = [[/^(fwd|front)/i, "Front-wheel drive"], [/^(rwd|rear)/i, "Rear-wheel drive"],
  [/^(awd|4wd|4x4|all|four)/i, "Four-wheel drive"]];

export function specGroups(car: Vehicle): { title: string; rows: Row[] }[] {
  const s = car.featureInfo?.specs ?? {};
  const row = <T,>(label: string, value: T | null | undefined, show: (v: T) => string = String): Row[] =>
    (value === undefined || value === null || value === "" ? [] : [[label, show(value)]]);
  const unit = (u: string) => (n: number) => `${n.toLocaleString("en-GB")} ${u}`;
  const metres = (mm: number) => `${(mm / 1000).toFixed(2)} m`;
  return [
    { title: "Overview", rows: [
      ["Make", car.brand], ["Model", car.name], ...row("Version", s.variant), ["Year", car.year], ["Mileage", fmtMiles(car.mileage)],
      ...row("Colour", car.colour || null), ["Body style", car.body], ...row("Doors", s.doors), ...row("Seats", car.seats ?? s.seats),
      ["Price", car.status === "SOLD" ? "Sold" : fmt(car.price)],
    ] as Row[] },
    { title: "Engine and gearbox", rows: [
      ["Fuel", car.fuel], ...row("Engine size", car.engineCc || s.engine_cc, (cc) => `${(Math.round(cc / 100) / 10).toFixed(1)}L`),
      ...row("Power", s.power_bhp, unit("bhp")), ...row("Torque", s.torque_nm, unit("Nm")), ["Gearbox", car.gearbox], ...row("Gears", s.gears),
      ...row("Driven wheels", s.drive, (d) => DRIVE.find(([rx]) => rx.test(d))?.[1] ?? d),
    ] as Row[] },
    { title: "Performance and economy", rows: [
      ...row("0 to 60 mph", s.zero_sixty, unit("seconds")), ...row("Top speed", s.top_speed, unit("mph")), ...row("MPG", car.mpg ?? s.mpg),
      ...row("CO2", s.co2, unit("g/km")), ...row("Emissions", s.euro, (e) => (/^euro/i.test(e) ? e : `Euro ${e}`)),
    ] },
    { title: "Battery and charging", rows: [
      ...row("Electric range", s.ev_range, unit("miles")), ...row("Battery", s.battery_kwh, unit("kWh")),
      ...row("Fastest charging", s.charge_kw, unit("kW")), ...row("10% to 80% charge, at best", s.charge_minutes, unit("minutes")),
    ] },
    { title: "Size and safety", rows: [
      ...row("Length", s.length_mm, metres), ...row("Width", s.width_mm, metres), ...row("Height", s.height_mm, metres),
      ...row("Weight", s.weight_kg, unit("kg")), ...row("Can tow, braked trailer", s.tow_kg, unit("kg")),
      ...row("Euro NCAP safety rating", s.ncap, (n) => `${n} out of 5 stars`),
    ] },
  ].filter((g) => g.rows.length > 0);
}
