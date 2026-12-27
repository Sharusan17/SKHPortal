// Alerts on this phone or computer while the admin is closed. The browser gives this device an address,
// the server keeps it (api/alerts.py), and public/sw.js shows what arrives. Off until someone turns it on here.
import { api } from "./api.js";

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };
const wanted = (who) => read(`live-push:${who}`) ?? read(`live-desktop:${who}`) ?? false; // live-desktop: the switch before this one

const SUPPORTED = typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator
  && "PushManager" in window && "Notification" in window;
const APPLE_PHONE = typeof navigator !== "undefined"
  && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

let worker = null; // asked for once, before the button is pressed: Safari only shows its question straight after a tap
const ready = () => {
  worker ??= navigator.serviceWorker.register("/admin/sw.js").then((reg) => {
    if (reg.active) return reg;
    const w = reg.installing || reg.waiting;
    return new Promise((ok, no) => w.addEventListener("statechange", () => {
      if (w.state === "activated") ok(reg);
      if (w.state === "redundant") no(new Error("This browser couldn't turn alerts on. Reload the page and try again."));
    }));
  }).catch((e) => { worker = null; throw e; });
  return worker;
};

const bytes = (key) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const same = (a, b) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function subscribe(publicKey) {
  const reg = await ready();
  const key = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; } // the other business's
  // Some networks block the browser's alert service, and then it never answers.
  sub ??= await Promise.race([
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
    new Promise((_, no) => setTimeout(() => no(new Error("Your browser couldn't reach its alert service. Check the connection and try again.")), 20000)),
  ]);
  await api.post("/admin/api/me/alerts/device", sub.toJSON());
}

/** This device: "on", "off", "blocked" (in the browser's settings), "install" (an iPhone that needs the admin on
 *  its Home Screen first) or "none" (this browser can't). Someone who had it on is put back on. */
export async function checkDevice(who, publicKey) {
  if (!SUPPORTED) return APPLE_PHONE ? "install" : "none";
  ready().catch(() => {});
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted" || !wanted(who)) return "off";
  try { await subscribe(publicKey); return "on"; } catch { return "off"; }
}

export async function turnOn(who, publicKey) {
  const answer = await Notification.requestPermission(); // first, while the tap still counts
  if (answer !== "granted") return answer === "denied" ? "blocked" : "off";
  await subscribe(publicKey);
  write(`live-push:${who}`, true);
  return "on";
}

async function forget() {
  const reg = await navigator.serviceWorker.getRegistration("/admin/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.post("/admin/api/me/alerts/device/remove", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export async function turnOff(who) {
  write(`live-push:${who}`, false);
  await forget();
}

/** Signing out stops this device's alerts, so a shared computer doesn't go on showing customers' messages. They come
 *  back when the same person signs in here again. Never holds up signing out. */
export async function pauseDevice() {
  if (!SUPPORTED) return;
  await Promise.race([forget().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]);
}
