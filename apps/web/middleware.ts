// The admin is its own service, and Railway puts it to sleep when nobody is using it. A request that arrived
// while it was starting used to fail with "Internal Server Error". So before anything is handed to the admin
// (the /admin rewrites in next.config.mjs), this checks it answers, and waits for it if it doesn't.
//
// Only the check is repeated, never the visitor's own request, so nothing can be saved twice.
import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: ["/admin", "/admin/:path*"] };

const CHECK = (process.env.ADMIN_URL || "http://127.0.0.1:8501").replace(/\/+$/, "") + "/admin/api/version"; // needs no sign-in
const PAGE_WAIT = 6_000; // someone looking at a blank tab: then show the "waking up" page, which tries again
const DATA_WAIT = 25_000; // the page's own requests, which can't show one
const TRUST = 30_000; // it answered this recently: no need to ask again (it takes minutes of quiet to fall asleep)

let answeredAt = 0;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function awake(wait: number): Promise<boolean> {
  const start = Date.now();
  if (start - answeredAt < TRUST) return true;
  for (;;) {
    try {
      const r = await fetch(CHECK, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
      if (r.status < 500) {
        answeredAt = Date.now();
        return true;
      }
    } catch {
      // still asleep or starting
    }
    if (Date.now() - start >= wait) return false;
    await pause(300);
  }
}

const WAKING = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="2"><meta name="robots" content="noindex"><title>Waking up</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6f7;color:#17181a;font:16px/1.5 system-ui,sans-serif}
main{max-width:22rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:1.2rem 0 .4rem}p{margin:0 0 .6rem;color:#4b4f55}
i{display:block;width:34px;height:34px;margin:auto;border:3px solid #d5d8dc;border-top-color:#17181a;border-radius:50%;animation:s 1s linear infinite}
@keyframes s{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){i{animation:none}}
</style></head><body><main role="status"><i></i><h1>Waking up, one moment</h1><p>This page opens by itself in a few seconds.</p>
<p>Still here after a minute? Something else is wrong, so please tell whoever looks after the website.</p></main></body></html>`;

export async function middleware(req: NextRequest) {
  const page = req.method === "GET" && (req.headers.get("accept") ?? "").includes("text/html");
  if (await awake(page ? PAGE_WAIT : DATA_WAIT)) return NextResponse.next();
  const headers = { "Cache-Control": "no-store", "Retry-After": "2" };
  if (page) return new NextResponse(WAKING, { status: 503, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  const saving = req.method !== "GET" && req.method !== "HEAD";
  return NextResponse.json(
    { detail: `The admin is still waking up.${saving ? " Nothing was saved." : ""} Try again in a moment.` },
    { status: 503, headers },
  );
}
