// One website service shows every business's site, picked by the domain the visitor used:
//   SKH's domain  the SKH group pages, and SKH's car pages at /stock, /contact ...
//   ACE_URL       ACE's website, the whole of it
// ACE_URL is ACE's own address, set once its domain is connected. Until then SKH's domain keeps the ACE
// pages at /prestige, exactly as before; afterwards /prestige forwards to ACE's domain. Set the same ACE_URL
// on the backend and admin services. It is read when the site is built, so redeploy after changing it.
const ACE_URL = (process.env.ACE_URL || "").trim().replace(/\/+$/, "");
if (ACE_URL && !/^https?:\/\/[^/]+$/.test(ACE_URL)) throw new Error("ACE_URL must be a full address, such as https://www.example.co.uk");
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "").trim() || "https://www.skhinc.co.uk";
const bare = (url) => new URL(url).hostname.replace(/^www\./, "");
if (ACE_URL && bare(ACE_URL) === bare(SITE_URL)) throw new Error("ACE_URL must be ACE's own domain, not the same one as NEXT_PUBLIC_SITE_URL.");
if ((process.env.BUSINESS || "").trim().toLowerCase() === "ace") {
  throw new Error("Remove BUSINESS: one website now serves both SKH and ACE. See docs/DEALERPORTAL.md.");
}

// The admin (accounts, VAT, invoices) is its own service in apps/admin. The website forwards everything
// under /admin to it, so it lives at skhinc.co.uk/admin.
// ADMIN_URL: the admin service's address (Railway private URL in production).
const ADMIN_URL = (process.env.ADMIN_URL || "http://127.0.0.1:8501").replace(/\/+$/, "");

// The car pages in app/site/[site], each reached through a rewrite below. Listed one by one because pictures
// live under /prestige too.
const HOME = "";
const PAGES = ["/stock", "/stock/:slug", "/sell-your-car", "/source-a-car", "/after-sale", "/contact", "/valuation"];

// ACE's domain, with or without the www
const onAce = ACE_URL && [{ type: "host", value: `(?:www\\.)?${bare(ACE_URL).replace(/\./g, "\\.")}` }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { ACE_URL }, // so the pages can read it in the browser too
  // The admin app's own routing handles /admin and /admin/ (no redirect loop through the proxy).
  skipTrailingSlashRedirect: true,
  // All temporary (307): browsers remember a permanent one, which would make going back hard.
  async redirects() {
    return [
      // the inside address of the car pages, only ever reached through the rewrites below
      { source: "/site/:path*", destination: "/", permanent: false },
      ...(ACE_URL ? [
        ...[HOME, ...PAGES].map((p) => ({ source: `/prestige${p}`, destination: `${ACE_URL}${p}`, permanent: false })),
        // one admin page, on SKH's domain; only the car photos are served on ACE's domain too
        { source: "/admin/:path((?!api/public/).*)", has: onAce, destination: `${SITE_URL.replace(/\/+$/, "")}/admin/:path`, permanent: false },
        { source: "/admin", has: onAce, destination: `${SITE_URL.replace(/\/+$/, "")}/admin`, permanent: false },
      ] : []),
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...(ACE_URL ? [
          ...[HOME, ...PAGES].map((p) => ({ source: p || "/", has: onAce, destination: `/site/ace${p}` })),
          // SKH's group pages and the previews aren't part of ACE's site: "page not found" there
          ...["divisions", "skh-preview", "ace-preview"].map((p) => ({ source: `/${p}/:path*`, has: onAce, destination: "/none" })),
          // SKH's home page stays the group page, so only the car pages are added
          ...PAGES.map((p) => ({ source: p, missing: onAce, destination: `/site/skh${p}` })),
        ] : []),
        // the ACE look on SKH's domain (forwarded above once ACE has its own), and the admin's previews
        ...["prestige", "skh-preview", "ace-preview"].flatMap((s) => [HOME, ...PAGES].map((p) => ({ source: `/${s}${p}`, destination: `/site/${s}${p}` }))),
      ],
      afterFiles: [
        { source: "/admin", destination: `${ADMIN_URL}/admin` },
        { source: "/admin/:path*", destination: `${ADMIN_URL}/admin/:path*` },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
