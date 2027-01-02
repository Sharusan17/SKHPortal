import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import { getReviews } from "@/shared/lib/api";
import { pageMeta, pageSite } from "@/shared/lib/page";
import { getSettings } from "@/shared/lib/settings-server";
import BookForm from "@/sites/ace/autocare/BookForm";
import { offered, pageInfo, pagePath } from "@/sites/ace/autocare/data";
import Main from "@/sites/ace/autocare/Main";
import { MakePage, ServicePage } from "@/sites/ace/autocare/ServicePage";
import ServicesPage from "@/sites/ace/autocare/ServicesPage";
import "@/sites/ace/home.css";
import "@/sites/ace/autocare/autocare.css";

type Props = { params: { site: string; page?: string[] }; searchParams: { service?: string | string[]; group?: string | string[] } };

/** ACE only, and only once Autocare is switched on in the admin. The admin's preview shows it either way. */
async function find(params: Props["params"]) {
  const site = pageSite(params);
  const settings = await getSettings(site);
  const slug = params.page?.join("/") ?? "";
  const info = site.brand.key === "ace" && (settings.autocare || site.preview) ? pageInfo(slug, settings.autocareHidden) : null;
  return info ? { site, slug, info, now: offered(settings.autocareHidden) } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const at = await find(params);
  return at ? pageMeta(at.site, pagePath(at.slug), at.info) : {};
}

export default async function AutocarePage({ params, searchParams }: Props) {
  const { site, slug, now } = (await find(params)) ?? notFound();
  const one = (v?: string | string[]) => (typeof v === "string" ? v : "");
  const service = one(searchParams.service);
  const page = now.pages.find((p) => p.slug === slug);
  const make = now.makes.find((m) => m.slug === slug);
  return (
    <>
      <CarNav />
      <main className="phome autocare">
        {!slug && <Main reviews={await getReviews(site, "autocare")} />}
        {slug === "services" && <ServicesPage start={one(searchParams.group)} />}
        {slug === "book" && <BookForm key={service} start={now.has(service) ? service : undefined} />}
        {page && <ServicePage page={page} />}
        {make && <MakePage key={slug} make={make} />}
      </main>
      <CarFooter />
    </>
  );
}
