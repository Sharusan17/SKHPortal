import Link from "next/link";
import PlaceholderPhoto from "@/components/PlaceholderPhoto";
import { fmt, fmtMiles, type Vehicle } from "@/lib/cars";

export default function CarCard({ car }: { car: Vehicle }) {
  const sold = car.status === "SOLD";
  return (
    <Link className={"panel sheen car-card reveal" + (sold ? " is-sold" : "")} href={`/prestige/stock/${car.slug}`}>
      <div className="car-photo">
        {car.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="car-img" src={car.images[0].url} alt={car.images[0].alt ?? car.name} />
        ) : (
          <PlaceholderPhoto label={car.name} />
        )}
        {sold && <span className="car-sold">Sold</span>}
        <span className="car-price">{sold ? "Sold" : fmt(car.price)}</span>
      </div>
      <div className="car-body">
        <h3 className="car-name">{car.name}</h3>
        <div className="car-chips">
          <span className="chip">{car.year}</span>
          <span className="chip">{fmtMiles(car.mileage)}</span>
          <span className="chip">{car.fuel}</span>
          <span className="chip">{car.gearbox}</span>
        </div>
        <div className="car-foot">
          {sold ? (
            <span className="car-mo">No longer available</span>
          ) : car.monthly > 0 ? (
            <span className="car-mo">from <strong>{fmt(car.monthly)}</strong>/mo<i>*</i></span>
          ) : (
            <span className="car-mo">Ready to drive away</span>
          )}
          <span className="btn btn-cream car-view">View</span>
        </div>
      </div>
    </Link>
  );
}
