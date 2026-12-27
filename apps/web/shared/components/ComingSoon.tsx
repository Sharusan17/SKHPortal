import BrandLogo from "./BrandLogo";
import type { Vehicle } from "@/shared/lib/cars";
import "./coming-soon.css";

/** Stands in for a car's photos until the first one is added. A sold car has none on the way, so it gets just the logo. */
export default function ComingSoon({ car }: { car: Vehicle }) {
  const sold = car.status === "SOLD";
  return (
    <div className="soon" role="img" aria-label={`${car.name}: ${sold ? "no photos" : "photos coming soon"}`}>
      <BrandLogo />
      {!sold && (
        <>
          <strong>Coming soon</strong>
          <span>Photos on the way</span>
        </>
      )}
    </div>
  );
}
