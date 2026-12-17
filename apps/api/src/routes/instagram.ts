import { Router } from "express";

const router = Router();

// The ACE Instagram feed for the website's "Follow us on Instagram" grid.
//
// The token lives only in this service's environment (INSTAGRAM_TOKEN). Two kinds work:
//  - "IG…" tokens from Instagram Login: graph.instagram.com/me/media
//  - "EAA…" tokens from Facebook Login: graph.facebook.com/{INSTAGRAM_USER_ID}/media
// Posts are kept in memory for an hour, so Instagram is asked at most once an hour.
// Any problem (no token, expired token, Instagram down) returns an empty list and the
// website falls back to stock photos; the reason is logged, never sent to the browser.

export type InstaPost = { id: string; image: string; url: string; caption: string; takenAt: string | null };

const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000; // after a failure, try again sooner
const LIMIT = 16;
const FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";

let cache: { posts: InstaPost[]; until: number } = { posts: [], until: 0 };
let inflight: Promise<InstaPost[]> | null = null;

type RawMedia = {
  id: string; caption?: string; media_type?: string; media_url?: string;
  thumbnail_url?: string; permalink?: string; timestamp?: string;
};

export function feedUrl(token: string, userId?: string): string | null {
  const q = `fields=${FIELDS}&limit=${LIMIT}&access_token=${encodeURIComponent(token)}`;
  if (token.startsWith("IG")) return `https://graph.instagram.com/v21.0/me/media?${q}`;
  if (userId) return `https://graph.facebook.com/v21.0/${encodeURIComponent(userId)}/media?${q}`;
  return null;
}

/** Turn Instagram's media list into grid tiles: videos use their cover image, anything without a picture is dropped. */
export function toPosts(data: RawMedia[]): InstaPost[] {
  return data
    .map((m) => ({
      id: m.id,
      image: (m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url) ?? "",
      url: m.permalink ?? "https://www.instagram.com/4c3prestigemotors",
      caption: (m.caption ?? "").split("\n")[0].slice(0, 140),
      takenAt: m.timestamp ?? null,
    }))
    .filter((p) => p.image.startsWith("https://"));
}

async function load(): Promise<InstaPost[]> {
  const token = process.env.INSTAGRAM_TOKEN?.trim();
  if (!token) return [];
  const url = feedUrl(token, process.env.INSTAGRAM_USER_ID?.trim());
  if (!url) {
    console.warn("Instagram: an EAA token also needs INSTAGRAM_USER_ID");
    return [];
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const body = (await res.json().catch(() => ({}))) as { data?: RawMedia[]; error?: { message?: string } };
  if (!res.ok || !Array.isArray(body.data)) {
    throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  }
  return toPosts(body.data);
}

export async function getPosts(): Promise<InstaPost[]> {
  if (Date.now() < cache.until) return cache.posts;
  inflight ??= load()
    .then((posts) => {
      cache = { posts, until: Date.now() + TTL_MS };
      return posts;
    })
    .catch((err) => {
      console.error("Instagram feed failed:", err instanceof Error ? err.message : err);
      // keep showing the last good posts for a while rather than dropping to nothing
      cache = { posts: cache.posts, until: Date.now() + RETRY_MS };
      return cache.posts;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

// GET /api/instagram — latest posts for the website grid (public data only, no token).
router.get("/", async (_req, res) => {
  const posts = await getPosts();
  res.set("Cache-Control", "public, max-age=600");
  res.json({ posts });
});

export default router;
