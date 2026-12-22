import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import CarView from "./CarView";
import { getVehicle, getVehicles } from "@/lib/api";
import { fmt, fmtMiles, isExample, type Vehicle } from "@/lib/cars";
import { JsonLd, ACE_BUSINESS_ID } from "@/components/AceJsonLd";
import { sized } from "@/lib/photo";
import { absolute, SITE_URL } from "@/lib/site";
import "../../prestige.css";
import "../stock.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const car = await getVehicle(params.slug);
  if (!car) return { title: { absolute: "Car not found | ACE Prestige Motors" } };
  const title = `${car.year} ${car.name}, ${fmt(car.price)} | ACE Prestige Motors`;
  const description = `${car.name}. ${car.year} · ${fmtMiles(car.mileage)} · ${car.fuel} · ${car.gearbox}. ${fmt(
    car.price
  )} at ACE Prestige Motors, Ilford. 120-point inspected, reserve online for £99.`;
  const photo = car.images[0]?.url;
  // the car's own photo as the share preview (falls back to the ACE picture when it has none)
  const images = [
    photo
      ? { url: absolute(sized(photo, 1200)), width: 1200, alt: car.images[0]?.alt ?? car.name }
      : { url: absolute("/prestige/opengraph-image.png"), width: 1200, height: 630, alt: "ACE Prestige Motors" },
  ];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/prestige/stock/${car.slug}` },
    openGraph: { title: `${car.name}, ${fmt(car.price)}`, description, siteName: "ACE Prestige Motors", type: "website", locale: "en_GB", images },
    twitter: { card: "summary_large_image", title: `${car.name}, ${fmt(car.price)}`, description, images: images.map((i) => i.url) },
  };
}

export default async function CarPage({ params }: { params: { slug: string } }) {
  const car = await getVehicle(params.slug);
  if (!car) notFound();

  // Similar cars, up to 3: never sold ones; same body type counts most, then a similar price
  // (within about a quarter either way), then the same make. Real cars come before examples.
  const all = await getVehicles().catch(() => [] as Vehicle[]);
  const others = all.filter((v) => v.id !== car.id && v.status !== "SOLD");
  const near = (v: Vehicle) => Math.abs(v.price - car.price) / Math.max(car.price, 1);
  const score = (v: Vehicle) =>
    (v.body === car.body ? 4 : 0) + (near(v) <= 0.25 ? 3 : near(v) <= 0.5 ? 1 : 0) + (v.brand === car.brand ? 2 : 0) + (isExample(v) ? 0 : 0.5);
  const related = others.sort((a, b) => score(b) - score(a) || near(a) - near(b)).slice(0, 3);

  return (
    <>
      <PrestigeNav />
      {!isExample(car) && <JsonLd data={carData(car)} />}
      <CarView car={car} related={related} />
      <AceFooter />
    </>
  );
}

// The car's details for Google (price, mileage, year, photos), linked to the dealer.
function carData(car: Vehicle) {
  const url = `${SITE_URL}/prestige/stock/${car.slug}`;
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
    image: car.images.slice(0, 6).map((i) => absolute(sized(i.url, 1200))),
    ...(car.description ? { description: car.description.slice(0, 500) } : {}),
    offers: {
      "@type": "Offer",
      url,
      price: car.price,
      priceCurrency: "GBP",
      availability: car.status === "AVAILABLE" ? "https://schema.org/InStock" : car.status === "RESERVED" ? "https://schema.org/LimitedAvailability" : "https://schema.org/SoldOut",
      seller: { "@id": ACE_BUSINESS_ID },
    },
  };
}
