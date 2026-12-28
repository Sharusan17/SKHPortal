import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import CarView from "@/shared/pages/CarView";
import { getVehicle, getVehicles } from "@/shared/lib/api";
import { fmt, fmtMiles, isExample, type Vehicle } from "@/shared/lib/cars";
import { dealerId, JsonLd } from "@/shared/components/DealerJsonLd";
import { sized } from "@/shared/lib/photo";
import { pageMeta, pageSite } from "@/shared/lib/page";
import type { Site } from "@/shared/lib/site";
import "@/shared/pages/prestige.css";
import "@/shared/pages/stock.css";

type Props = { params: { site: string; slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = pageSite(params);
  const { name, town } = site.brand;
  const car = await getVehicle(site, params.slug);
  if (!car) return { title: { absolute: `Car not found | ${name}` } };
  const photo = car.images[0]?.url;
  const sold = car.status === "SOLD"; // then no price anywhere, and nothing to reserve
  const spec = `${car.name}. ${car.year} · ${fmtMiles(car.mileage)} · ${car.fuel} · ${car.gearbox}.`;
  const at = `at ${name}${town ? `, ${town}` : ""}`;
  return pageMeta(site, `/stock/${car.slug}`, {
    title: `${car.year} ${car.name}, ${sold ? "sold" : fmt(car.price)} | ${name}`,
    share: `${car.name}, ${sold ? "sold" : fmt(car.price)}`,
    description: sold
      ? `${spec} Sold ${at}. Tell us if you want one like it and we'll find it for you.`
      : `${spec} ${fmt(car.price)} ${at}. 120-point inspected, reserve online for £99.`,
    // the car's own photo as the share preview (without one, the business's share picture)
    images: photo ? [{ url: site.file(sized(photo, 1200)), width: 1200, alt: car.images[0]?.alt ?? car.name }] : undefined,
  });
}

export default async function CarPage({ params }: Props) {
  const site = pageSite(params);
  const car = await getVehicle(site, params.slug);
  if (!car) notFound();

  // Similar cars, up to 3: never sold ones; same body type counts most, then a similar price
  // (within about a quarter either way), then the same make. Real cars come before examples.
  const all = await getVehicles(site).catch(() => [] as Vehicle[]);
  const others = all.filter((v) => v.id !== car.id && v.status !== "SOLD");
  const near = (v: Vehicle) => (car.price ? Math.abs(v.price - car.price) / car.price : 0); // a sold car has no price to compare
  const score = (v: Vehicle) =>
    (v.body === car.body ? 4 : 0) + (near(v) <= 0.25 ? 3 : near(v) <= 0.5 ? 1 : 0) + (v.brand === car.brand ? 2 : 0) + (isExample(v) ? 0 : 0.5);
  const related = others.sort((a, b) => score(b) - score(a) || near(a) - near(b)).slice(0, 3);

  return (
    <>
      <CarNav />
      {!isExample(car) && <JsonLd data={carData(site, car)} />}
      <CarView car={car} related={related} />
      <CarFooter />
    </>
  );
}

// The car's details for Google (price, mileage, year, photos), linked to the dealer.
function carData(site: Site, car: Vehicle) {
  const url = site.url(`/stock/${car.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Car",
    name: car.name,
    url,
    brand: { "@type": "Brand", name: car.brand },
    bodyType: car.body,
    fuelType: car.fuel,
    vehicleTransmission: car.gearbox,
    vehicleModelDate: String(car.year),
    ...(car.colour ? { color: car.colour } : {}),
    ...(car.seats ? { vehicleSeatingCapacity: car.seats } : {}),
    mileageFromOdometer: { "@type": "QuantitativeValue", value: car.mileage, unitCode: "SMI" },
    itemCondition: "https://schema.org/UsedCondition",
    image: car.images.slice(0, 6).map((i) => site.file(sized(i.url, 1200))),
    ...(car.description ? { description: car.description.slice(0, 500) } : {}),
    ...(car.status === "SOLD" ? {} : {
      offers: {
        "@type": "Offer",
        url,
        price: car.price,
        priceCurrency: "GBP",
        availability: car.status === "AVAILABLE" ? "https://schema.org/InStock" : "https://schema.org/LimitedAvailability",
        seller: { "@id": dealerId(site) },
      },
    }),
  };
}
