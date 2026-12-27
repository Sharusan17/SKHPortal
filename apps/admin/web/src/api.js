import { pauseDevice } from "./push.js";

// Thin wrapper over fetch for the Python API. Errors carry the server's "detail" message.

// Which business this tab is showing, sent with every request. If someone signs in as the other
// business in another tab, the server refuses this tab's requests and it reloads.
let business = "";
export const setBusiness = (key) => { business = key || ""; };
// Names this browser tab, so the server can tell it about changes made anywhere but here (see live.jsx).
const tab = Math.random().toString(36).slice(2, 12);
// These only work something out, or save a choice about alerts: nothing the page is showing is saved.
const ONLY_LOOKS = /\/api\/(lookup\/|auth\/|sale-preview|invoices\/(totals|check|draft)|me\/alerts)/;
export async function send(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...opts.headers, "X-Tab": tab, ...(business ? { "X-Business": business } : {}) } });
  if (res.status === 409) {
    const now = (await res.clone().json().catch(() => null))?.business;
    if (now && now !== business) window.dispatchEvent(new Event("business-changed"));
  }
  return res;
}

async function request(method, url, body, aside = false) {
  const opts = { method, headers: {} };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await send(url, opts);
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      // Not JSON: a crash or a proxy's error page. Say what happened instead of a parse error.
      if (!res.ok) throw new Error(`Server error (${res.status}). Try again, and if it keeps happening, tell your admin.`);
      throw new Error("The server sent back something unexpected. Try again.");
    }
  }
  if (res.status === 401) window.dispatchEvent(new Event("auth-required")); // session ended
  // A user's change is held for an admin to approve: nothing was saved yet. Callers see this as a
  // failed save (so their form keeps what was typed); useAction shows the message as information.
  if (res.status === 202 && data && data.pending) {
    window.dispatchEvent(new Event("approvals-changed"));
    const err = new Error(data.message || "Sent to an admin for approval.");
    err.pending = true;
    throw err;
  }
  if (!res.ok) {
    const detail = data && data.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  if (method !== "GET" && !aside && !ONLY_LOOKS.test(url)) window.dispatchEvent(new Event("saved"));
  return data;
}

const withQuery = (url, params) =>
  params ? `${url}?${new URLSearchParams(params).toString()}` : url;

export const api = {
  get: (url, params) => request("GET", withQuery(url, params)),
  post: (url, body, params) => request("POST", withQuery(url, params), body),
  // Saves something apart from what the page is showing, so anything typed there still counts as unsaved (live.jsx).
  aside: (url, body) => request("POST", url, body, true),
  put: (url, body) => request("PUT", url, body),
  patch: (url, body) => request("PATCH", url, body),
  del: (url, params) => request("DELETE", withQuery(url, params)),
};

// Sign out: the server clears the session cookie, then the app shows the sign-in page.
export async function signOut() {
  await pauseDevice();
  await fetch("/admin/api/auth/logout", { method: "POST" }).catch(() => {});
  window.dispatchEvent(new Event("auth-required"));
}

// Downloads come back with Content-Disposition: attachment, so navigating saves the file.
export function download(url, params) {
  const a = document.createElement("a");
  a.href = withQuery(url, params);
  document.body.appendChild(a);
  a.click();
  a.remove();
}
