// Which website a page belongs to. One set of pages serves every business: next.config.mjs looks at the
// domain (or the /prestige and preview addresses) and picks one of the sites below.
//   skh          SKH's car pages on SKH's own domain, once ACE has its own (ACE_URL is set)
//   ace          ACE's website on ACE's own domain
//   prestige     until then: the ACE look at /prestige on SKH's domain, showing SKH's stock, as it always has
//   *-preview    the same sites, shown inside the admin's Website page (ACE's on both domains)
import { ACE } from "@/sites/ace/brand";
import { SKH } from "@/sites/skh/brand";
import type { Brand } from "./brand";

export type SiteId = "skh" | "ace" | "prestige" | "skh-preview" | "ace-preview";

export type Site = {
  id: SiteId;
  /** whose cars, enquiries and settings these are */
  business: "skh" | "ace";
  brand: Brand;
  /** sent to the backend with every request, so it answers for the right business */
  query: string;
  /** shown inside the admin only: kept out of Google */
  preview: boolean;
  /** a page's address within this site: href("/stock"), href() for its home, href("#finance") */
  href: (path?: string) => string;
  /** the same as a full address, for Google and share previews */
  url: (path?: string) => string;
  /** a picture's full address (photos may already be absolute) */
  file: (pathOrUrl: string) => string;
};

const clean = (s: string | undefined) => (s ?? "").trim().replace(/\/+$/, "");
/** SKH's own address. */
export const SITE_URL = clean(process.env.NEXT_PUBLIC_SITE_URL) || "https://www.skhinc.co.uk";
/** ACE's own address; "" until its domain is connected. */
export const ACE_URL = clean(process.env.ACE_URL);

/** Where SKH's car pages send links that ACE's site has on its home page: SKH's home is the group page. */
const ON_GROUP_PAGE: Record<string, string> = { "": "/", "#finance": "/divisions/finance", "#services": "/#divisions" };

function make(id: SiteId, business: "skh" | "ace", brand: Brand, base: string, origin: string, look = ""): Site {
  const href = (path = "") => {
    if (brand === SKH && path in ON_GROUP_PAGE) return ON_GROUP_PAGE[path];
    const p = base + path;
    return p.startsWith("/") ? p : `/${p}`;
  };
  const file = (u: string) => (/^https?:\/\//.test(u) ? u : `${origin}${u.startsWith("/") ? "" : "/"}${u}`);
  return {
    id, business, brand, href, file, preview: id.endsWith("-preview"),
    query: `business=${business}${look && `&look=${look}`}`,
    url: (path = "") => file(href(path)),
  };
}

const SITES: Record<SiteId, Site> = {
  skh: make("skh", "skh", SKH, "", SITE_URL, "skh"),
  ace: make("ace", "ace", ACE, "", ACE_URL || SITE_URL),
  prestige: make("prestige", "skh", ACE, "/prestige", SITE_URL, "prestige"),
  "skh-preview": make("skh-preview", "skh", SKH, "/skh-preview", SITE_URL, "skh"),
  "ace-preview": make("ace-preview", "ace", ACE, "/ace-preview", SITE_URL),
};

export const siteFor = (id: SiteId): Site => SITES[id];

/** The site named in app/site/[site], an address only next.config.mjs uses; null when there is no such site. */
export const siteNamed = (name: string): Site | null =>
  Object.prototype.hasOwnProperty.call(SITES, name) ? SITES[name as SiteId] : null;

/** The page within its site, whichever address it was opened at: "/prestige/stock/x" and "/stock/x" -> "/stock/x". */
export const pageWithin = (pathname: string) => {
  const [first, ...rest] = pathname.replace(/^\/site\//, "/").split("/").slice(1);
  return siteNamed(first ?? "") ? `/${rest.join("/")}` : pathname;
};

/** SKH's car pages as they are today: its own once ACE has moved out, /prestige until then. */
export const GROUP_SITE = ACE_URL ? SITES.skh : SITES.prestige;

const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
/** The site a domain belongs to. Any address that isn't ACE's is SKH's. */
export const siteForHost = (host: string | null): Site =>
  (ACE_URL && host && bare(host) === bare(new URL(ACE_URL).host) ? SITES.ace : GROUP_SITE);

/** Links from SKH's group pages: to ACE's website, wherever it is now, and to SKH's own stock. */
export const ACE_HOME = ACE_URL || "/prestige";
export const SKH_STOCK = ACE_URL ? "/stock" : null;
