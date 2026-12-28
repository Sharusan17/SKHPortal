// Shows alerts sent to this device, even with the admin closed (api/alerts.py and the website API's push.ts).
// It does nothing else: pages are never kept or served from here, so it can't show an old version.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const pages = () => self.clients.matchAll({ type: "window", includeUncontrolled: true })
  .then((all) => all.filter((c) => new URL(c.url).pathname.startsWith("/admin")));

// Apple stops sending alerts to a site that receives one without showing it.
const mustShow = async () => {
  const sub = await self.registration.pushManager.getSubscription().catch(() => null);
  return !sub || new URL(sub.endpoint).hostname.endsWith(".push.apple.com");
};

// Is someone looking at the admin on this device, signed in, so it will pop up in the page? The page itself has to say so
// (src/live.jsx): the browser can go on calling a page focused just after it closes, and a signed-out one shows nothing.
const shownInPage = async () => {
  const asked = (await pages()).filter((c) => c.focused).map((c) => new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (m) => ok(m.data === true);
    setTimeout(() => ok(false), 1000);
    c.postMessage({ willYouShowIt: true }, [port2]);
  }));
  return (await Promise.all(asked)).includes(true);
};

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* shown as a plain alert below */ }
  e.waitUntil((async () => {
    if (d.tag !== "test" && !(await mustShow()) && (await shownInPage())) return;
    await self.registration.showNotification(d.title || "Something new in the admin", {
      body: d.body || "", tag: d.tag, silent: !!d.silent,
      // From the website, not /admin: fetching it mustn't wake the admin.
      icon: d.icon === "ace" ? "/logos/alert-ace.png" : "/logos/alert-skh.png", data: { url: d.url || "/admin/home" },
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/admin/home", self.location.origin);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/admin")) return;
  e.waitUntil((async () => {
    const [page] = await pages();
    if (!page) return self.clients.openWindow(url.href);
    page.postMessage({ open: url.pathname });
    return page.focus();
  })());
});
