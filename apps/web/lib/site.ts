// Which website this is (see next.config.mjs): the SKH group site, or ACE's own.
export const BUSINESS = process.env.BUSINESS === "ace" ? "ace" : "skh";
/** On the SKH site: ACE has its own site now (ACE_URL is set). */
export const ACE_MOVED = BUSINESS === "skh" && !!process.env.ACE_URL;
const ACE_BASE = BUSINESS === "ace" ? "" : process.env.ACE_URL || "/prestige";

/** An ACE page's address: aceHref("/stock") is /stock on ACE's own site and /prestige/stock on the SKH site,
 *  or the full address of ACE's site once SKH has been told where it is. aceHref() is the ACE home page. */
export const aceHref = (path = "") => {
  const url = ACE_BASE + path;
  return /^(\/|https?:)/.test(url) ? url : `/${url}`;
};

/** The SKH group's home page, from either site. */
export const GROUP_HOME = BUSINESS === "ace" ? "https://www.skhinc.co.uk" : "/";

// The live address of the website, used for the sitemap, share previews and Google details.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.skhinc.co.uk").replace(/\/+$/, "");

/** An absolute address for a path or a photo (photos may already be absolute). */
export const absolute = (pathOrUrl: string) => (/^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`);

/** The ACE share picture (WhatsApp, Facebook previews) for pages that have no photo of their own. */
export const ACE_SHARE_IMAGE = { url: `${SITE_URL}/prestige/opengraph-image.png`, width: 1200, height: 630, alt: "ACE Prestige Motors" };
