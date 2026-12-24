// One set of code runs two websites, each with its own services and database:
//   BUSINESS=skh (the default)  the SKH group site, with the ACE pages under /prestige
//   BUSINESS=ace                ACE's own site: the same ACE pages at /, /stock, /contact ...
// ACE_URL is set on the SKH site only, once ACE's own site is live: the ACE links and the old
// /prestige addresses then go there. All of these are read when the site is built, so redeploy after a change.
const BUSINESS = (process.env.BUSINESS || "").trim().toLowerCase() || "skh";
if (BUSINESS !== "skh" && BUSINESS !== "ace") throw new Error("BUSINESS must be skh or ace.");
const ACE = BUSINESS === "ace";
const ACE_URL = ACE ? "" : (process.env.ACE_URL || "").trim().replace(/\/+$/, "");
if (ACE_URL && !/^https?:\/\/[^/]+$/.test(ACE_URL)) throw new Error("ACE_URL must be a full address, such as https://www.example.co.uk");
if (ACE) {
  // Without these the site would fall back to SKH's address or to nothing at all.
  for (const k of ["NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_API_URL", "ADMIN_URL"]) {
    if (!process.env[k]?.trim()) throw new Error(`Set ${k}: the ACE website needs its own.`);
  }
}

// The admin dashboard (accounts, VAT, invoices) is its own service in apps/admin. The website
// forwards everything under /admin to it, so it lives at yoursite.com/admin.
// ADMIN_URL: the admin service's address (Railway private URL in production).
const ADMIN_URL = (process.env.ADMIN_URL || "http://127.0.0.1:8501").replace(/\/+$/, "");

// The ACE pages, as they sit under app/prestige. Listed one by one because pictures live under
// /prestige too, and those keep their address.
const ACE_PAGES = ["", "/stock", "/stock/:slug", "/sell-your-car", "/source-a-car", "/after-sale", "/contact", "/valuation"];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { BUSINESS, ACE_URL }, // so the pages can read them in the browser too
  // The admin app's own routing handles /admin and /admin/ (no redirect loop through the proxy).
  skipTrailingSlashRedirect: true,
  async redirects() {
    if (!ACE && !ACE_URL) return [];
    // Temporary (307): browsers remember a permanent one, which would make going back hard.
    return ACE_PAGES.map((p) => ({ source: `/prestige${p}`, destination: `${ACE_URL}${p}` || "/", permanent: false }));
  },
  async rewrites() {
    return {
      // before the site's own pages, or "/" would open the SKH home page
      beforeFiles: ACE ? ACE_PAGES.map((p) => ({ source: p || "/", destination: `/prestige${p}` })) : [],
      afterFiles: [
        { source: "/admin", destination: `${ADMIN_URL}/admin` },
        { source: "/admin/:path*", destination: `${ADMIN_URL}/admin/:path*` },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
