// The live address of the website, used for the sitemap, share previews and Google details.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.skhinc.co.uk").replace(/\/+$/, "");

/** An absolute address for a path or a photo (photos may already be absolute). */
export const absolute = (pathOrUrl: string) => (/^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`);

/** The ACE share picture (WhatsApp, Facebook previews) for pages that have no photo of their own. */
export const ACE_SHARE_IMAGE = { url: `${SITE_URL}/prestige/opengraph-image.png`, width: 1200, height: 630, alt: "ACE Prestige Motors" };
