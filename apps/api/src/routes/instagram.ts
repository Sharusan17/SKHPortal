import { Router } from "express";
import { siteOf, type Look } from "../businesses";

const router = Router();

// The Instagram feed for the website's "Follow us on Instagram" grid.
//
// The tokens live only in this service's environment: INSTAGRAM_TOKEN is ACE's account, SKH_INSTAGRAM_TOKEN
// would be SKH's. Neither site ever shows the other's. Two kinds work:
//  - "IG…" tokens from Instagram Login: graph.instagram.com/me/media
//  - "EAA…" tokens from Facebook Login: graph.facebook.com/{INSTAGRAM_USER_ID}/media
// Posts are kept in memory for an hour, so Instagram is asked at most once an hour.
// Any problem (no token, expired token, Instagram down) returns an empty list and the
// website falls back to stock photos; the reason is logged, never sent to the browser.

export type InstaPost = {
  id: string;
  image: string;            // grid picture (a video's cover)
  images: string[];         // every picture of the post (several for an album)
  url: string;
  caption: string;          // first line, for the grid
  fullCaption: string;      // whole caption, for the pop-up
  takenAt: string | null;
  likes: number | null;
  comments: number | null;
};

const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000; // after a failure, try again sooner
const LIMIT = 16;
const BASIC = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";
// Extra detail for the pop-up; if Instagram refuses any of it we fall back to BASIC.
const FULL = `${BASIC},like_count,comments_count,children{media_type,media_url,thumbnail_url}`;

type RawChild = { media_type?: string; media_url?: string; thumbnail_url?: string };
type RawMedia = RawChild & {
  id: string; caption?: string; permalink?: string; timestamp?: string;
  like_count?: number; comments_count?: number; children?: { data?: RawChild[] };
};
const picture = (m: RawChild) => (m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url) ?? "";

export function feedUrl(token: string, userId?: string, fields = FULL): string | null {
  const q = `fields=${fields}&limit=${LIMIT}&access_token=${encodeURIComponent(token)}`;
  if (token.startsWith("IG")) return `https://graph.instagram.com/v21.0/me/media?${q}`;
  if (userId) return `https://graph.facebook.com/v21.0/${encodeURIComponent(userId)}/media?${q}`;
  return null;
}

/** Turn Instagram's media list into grid tiles: videos use their cover image, anything without a picture is dropped. */
export function toPosts(data: RawMedia[]): InstaPost[] {
  return data
    .map((m) => {
      const image = picture(m);
      const kids = (m.children?.data ?? []).map(picture).filter((u) => u.startsWith("https://"));
      return {
        id: m.id,
        image,
        images: kids.length ? kids : [image],
        url: m.permalink ?? "https://www.instagram.com/4c3prestigemotors",
        caption: (m.caption ?? "").split("\n")[0].slice(0, 140),
        fullCaption: (m.caption ?? "").slice(0, 2200),
        takenAt: m.timestamp ?? null,
        likes: typeof m.like_count === "number" ? m.like_count : null,
        comments: typeof m.comments_count === "number" ? m.comments_count : null,
      };
    })
    .filter((p) => p.image.startsWith("https://"));
}

async function load(account: string): Promise<InstaPost[]> {
  const token = process.env[`${account}INSTAGRAM_TOKEN`]?.trim();
  if (!token) return [];
  const userId = process.env[`${account}INSTAGRAM_USER_ID`]?.trim();
  if (!feedUrl(token, userId)) {
    console.warn("Instagram: an EAA token also needs INSTAGRAM_USER_ID");
    return [];
  }
  const get = async (fields: string) => {
    const res = await fetch(feedUrl(token, userId, fields)!, { signal: AbortSignal.timeout(8000) });
    const body = (await res.json().catch(() => ({}))) as { data?: RawMedia[]; error?: { message?: string } };
    if (!res.ok || !Array.isArray(body.data)) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
    return body.data;
  };
  try {
    return toPosts(await get(FULL));
  } catch (err) {
    console.warn("Instagram: detailed fields refused, using basic ones:", err instanceof Error ? err.message : err);
    return toPosts(await get(BASIC));
  }
}

type Feed = { posts: InstaPost[]; until: number; inflight: Promise<InstaPost[]> | null };
const feeds = new Map<string, Feed>(); // one per account

export async function getPosts(look: Look): Promise<InstaPost[]> {
  const account = look === "skh" ? "SKH_" : "";
  const feed = feeds.get(account) ?? { posts: [], until: 0, inflight: null };
  feeds.set(account, feed);
  if (Date.now() < feed.until) return feed.posts;
  feed.inflight ??= load(account)
    .then((posts) => {
      Object.assign(feed, { posts, until: Date.now() + TTL_MS });
      return posts;
    })
    .catch((err) => {
      console.error("Instagram feed failed:", err instanceof Error ? err.message : err);
      // keep showing the last good posts for a while rather than dropping to nothing
      feed.until = Date.now() + RETRY_MS;
      return feed.posts;
    })
    .finally(() => { feed.inflight = null; });
  return feed.inflight;
}

// GET /api/instagram: latest posts for the website grid (public data only, no token).
router.get("/", async (_req, res) => {
  const posts = await getPosts(siteOf(res).look);
  res.set("Cache-Control", "public, max-age=600");
  res.json({ posts });
});

export default router;
