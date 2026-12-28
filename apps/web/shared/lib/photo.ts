// Right-sized photos: ask for a picture only as big as it is shown, so phones download far less.
//  - The admin's photos (/admin/api/public/photos/{id}/full, or .../public/ace/photos/... for ACE, and photos/sold/{id} for display-only sold cars) also come as a 400px "thumb".
//  - Unsplash photos (the example cars) are resized by Unsplash itself through ?w=.
// Anything else (Instagram, uploads) is returned untouched.

const DEALER = /^\/admin\/api\/public\/(?:[a-z]+\/)?photos\/(?:sold\/)?\d+\/full$/;

function unsplash(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.hostname === "images.unsplash.com" ? u : null;
  } catch {
    return null;
  }
}

/** The photo at about `width` pixels wide. */
export function sized(url: string, width: number): string {
  if (DEALER.test(url)) return width <= 400 ? url.replace(/\/full$/, "/thumb") : url;
  const u = unsplash(url);
  if (!u) return url;
  u.searchParams.set("w", String(width));
  u.searchParams.set("auto", "format");
  u.searchParams.set("fit", "crop");
  u.searchParams.set("q", "72");
  return u.toString();
}

/** A srcset so the browser picks the smallest picture that looks sharp; undefined when the host can't resize. */
export function srcSet(url: string, widths: number[]): string | undefined {
  if (DEALER.test(url)) return `${sized(url, 400)} 400w, ${url} 1600w`;
  if (!unsplash(url)) return undefined;
  return widths.map((w) => `${sized(url, w)} ${w}w`).join(", ");
}

/** Props for an <img>: right-sized src plus srcset/sizes where the host supports it. */
export function photoProps(url: string, sizes: string, widths = [480, 800, 1200, 1600]) {
  const set = srcSet(url, widths);
  return set ? { src: sized(url, widths[Math.min(1, widths.length - 1)]), srcSet: set, sizes } : { src: url };
}
