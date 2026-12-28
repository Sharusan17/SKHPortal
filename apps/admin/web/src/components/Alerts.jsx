import { useState } from "react";
import { api } from "../api.js";
import { LiveItem } from "../live.jsx";
import { Alert, Toggle, useLoad, useToast } from "./ui.jsx";

// Two of the tabs under the bell: earlier notifications, and what each person wants to be told about.

export function AlertHistory({ onOpen }) {
  const { data, error } = useLoad(() => api.get("/admin/api/me/alerts/history"), []);
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return <div className="reminders-empty muted">Loading</div>;
  if (!data.items.length) return <div className="reminders-empty muted">No notifications yet</div>;
  return (
    <ul className="live-list">
      {data.items.map((f) => (
        <li key={f.id}><button type="button" onClick={() => onOpen(f)}><LiveItem item={f} state /></button></li>
      ))}
    </ul>
  );
}

const TELL = [
  ["messages", "Website messages"],
  ["reservations", "Reservations"],
  ["requests", "Requests waiting for approval"],
  ["flags", "Questions put to you"],
];

export function AlertChoices({ live }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!live.prefs) return <div className="reminders-empty muted">Your settings didn't load. Reload the page to try again.</div>;
  const run = async (work) => {
    setBusy(true);
    try { await work(); } catch (e) { toast("error", e.message || "That didn't work. Try again."); } finally { setBusy(false); }
  };
  return (
    <div className="live-choices">
      <h3>This device</h3>
      {live.device === "install" ? (
        <>
          <p>To get alerts on an iPhone or iPad, add the admin to your Home Screen:</p>
          <ol>
            <li>In Safari, tap the Share button.</li>
            <li>Tap Add to Home Screen.</li>
            <li>Open it from there, sign in, then come back here.</li>
          </ol>
        </>
      ) : live.device === "blocked" ? (
        <p>Alerts are blocked. Allow notifications for this site in your browser or phone settings, then reload the page.</p>
      ) : live.device === "none" ? (
        <p>This browser can't show alerts. Try Chrome, Edge, Firefox or Safari.</p>
      ) : (
        <>
          <Toggle label="Alerts when the admin is closed" checked={live.device === "on"} disabled={busy || !live.device}
            onChange={(on) => run(() => live.switchDevice(on))} />
          {live.device === "on" && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
              onClick={() => run(async () => toast("success", (await api.post("/admin/api/me/alerts/test")).message))}>
              <span>Send a test</span>
            </button>
          )}
        </>
      )}
      <h3>Tell me about</h3>
      {TELL.map(([key, label]) => (
        <Toggle key={key} label={label} checked={live.prefs[key]} onChange={(on) => run(() => live.setPref(key, on))} />
      ))}
      <h3>Sound</h3>
      <Toggle label="Play a sound" checked={live.prefs.sound} onChange={(on) => run(() => live.setPref("sound", on))} />
    </div>
  );
}
