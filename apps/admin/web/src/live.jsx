import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgePoundSterling, Check, ClipboardCheck, Flag, Mail, MessageCircle, Phone, RefreshCw, X } from "lucide-react";
import { api } from "./api.js";
import { useToast } from "./components/ui.jsx";
import { replyText, waNumber } from "./pages/dealer/InboxPage.jsx";
import { checkDevice, turnOff, turnOn } from "./push.js";
import { navigate } from "./router.js";
import "./live.css";

// Live updates. Every few seconds the page asks the server what's new (api/live.py). New things pop up and
// wait under the bell until they've been seen. When something was changed elsewhere, the page loads its data
// again by itself (useLoad listens for "live-refresh"), but never while someone is filling something in.

const EVERY = 10000;
const AFTER_ERROR = 30000;
const SHOW_FOR = 12000;
const MOST_POPUPS = 3;
const ICONS = { inbox: Mail, reservation: BadgePoundSterling, request: ClipboardCheck, flag: Flag };

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
};

// Two short notes. Browsers only allow it once the person has clicked something on the page.
function chime() {
  try {
    const ctx = new AudioContext();
    [[660, 0], [880, 0.13]].forEach(([hz, at]) => {
      const note = ctx.createOscillator(), level = ctx.createGain(), t = ctx.currentTime + at;
      note.frequency.value = hz;
      level.gain.setValueAtTime(0.0001, t);
      level.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      note.connect(level).connect(ctx.destination);
      note.start(t);
      note.stop(t + 0.32);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* no sound here */ }
}

// Filters (data-filter) only change what is shown, so they don't count.
const TYPED = "input:not([type=button]):not([type=submit]):not([type=search]), textarea, select, [contenteditable=true]";

// Has something been typed or picked on this page and not saved yet? Cleared by a save or by leaving the page.
function useUnsaved() {
  const unsaved = useRef(false);
  useEffect(() => {
    let path = window.location.pathname;
    const edit = (e) => { if (e.target.closest?.(".main") && e.target.matches(TYPED) && !e.target.closest("[data-filter]")) unsaved.current = true; };
    const saved = () => { unsaved.current = false; };
    const moved = () => { if (window.location.pathname !== path) { path = window.location.pathname; saved(); } };
    document.addEventListener("input", edit, true);
    document.addEventListener("change", edit, true);
    window.addEventListener("saved", saved);
    window.addEventListener("popstate", moved);
    return () => {
      document.removeEventListener("input", edit, true);
      document.removeEventListener("change", edit, true);
      window.removeEventListener("saved", saved);
      window.removeEventListener("popstate", moved);
    };
  }, []);
  return unsaved;
}

const busy = () => !!document.querySelector('[aria-modal="true"]')
  || !!document.activeElement?.closest?.(".main")?.contains(document.activeElement) && document.activeElement.matches(TYPED)
    && !document.activeElement.closest("[data-filter]");

export function useLive(me) {
  const who = me ? `${me.site?.business || ""}:${me.email || ""}` : null;
  const [items, setItems] = useState([]);
  const [seen, setSeen] = useState([]);
  const [popups, setPopups] = useState([]);
  const [waiting, setWaiting] = useState(false); // a change is held back because something isn't saved
  const [alerts, setAlerts] = useState(null); // { prefs, public_key }: what this person wants (api/alerts.py)
  const [device, setDevice] = useState(null); // alerts on this phone or computer (push.js)
  const [round, setRound] = useState(0); // start afresh after a choice changes
  const answering = useRef(false); // the last check for new things worked, so this page can be relied on
  const now = useRef({}); // the latest choices, for the timer below
  now.current = { sound: alerts?.prefs.sound !== false, device };
  const unsaved = useUnsaved();
  const held = useRef(false);
  const hushed = useRef(false); // the held-back message was dismissed, until something else changes

  const markSeen = useCallback((ids) => {
    if (!who || !ids.length) return;
    const all = [...new Set([...read(`live-seen:${who}`, []), ...ids])].slice(-300);
    write(`live-seen:${who}`, all);
    setSeen(all);
  }, [who]);

  const refreshNow = useCallback(() => {
    held.current = false;
    unsaved.current = false;
    setWaiting(false);
    window.dispatchEvent(new Event("live-refresh"));
  }, [unsaved]);

  // Load again now if nothing is being filled in, otherwise hold it back and say so.
  const settle = useCallback(() => {
    if (!held.current) { setWaiting(false); return; }
    if (unsaved.current) setWaiting(!hushed.current);
    else if (!busy()) refreshNow();
  }, [refreshNow, unsaved]);

  useEffect(() => {
    if (!who) return undefined;
    setSeen(read(`live-seen:${who}`, []));
    let live = true, timer = null, asking = false, known = null, stamp = null;

    const popUp = (fresh) => {
      setPopups((old) => [...fresh, ...old].slice(0, MOST_POPUPS));
      // Away from the page, the device's own alert makes the sound. Two open tabs make it once.
      if (!now.current.sound || (now.current.device === "on" && !document.hasFocus())) return;
      if (read(`live-sound:${who}`, "") === fresh[0].id) return;
      write(`live-sound:${who}`, fresh[0].id);
      chime();
    };

    const ask = async () => {
      if (asking) return;
      asking = true;
      clearTimeout(timer);
      let next = EVERY;
      try {
        const d = await api.get("/admin/api/live");
        if (!live) return;
        answering.current = true;
        setItems((old) => (JSON.stringify(old) === JSON.stringify(d.items) ? old : d.items));
        setSeen((old) => { const now = read(`live-seen:${who}`, []); return now.length === old.length ? old : now; }); // another tab
        const ids = new Set(d.items.map((i) => i.id));
        setPopups((now) => (now.every((p) => ids.has(p.id)) ? now : now.filter((p) => ids.has(p.id)))); // dealt with
        // What was already waiting when the page opened goes under the bell without popping up.
        if (known) {
          const fresh = d.items.filter((i) => !known.has(i.id));
          if (fresh.length) popUp(fresh);
          ids.forEach((id) => known.add(id));
        } else known = ids;
        if (stamp !== null && stamp !== d.stamp) {
          held.current = true;
          hushed.current = false;
          ["inbox-changed", "jobs-changed", "approvals-changed"].forEach((e) => window.dispatchEvent(new Event(e)));
        }
        stamp = d.stamp;
        settle();
      } catch {
        next = AFTER_ERROR;
        answering.current = false;
      } finally {
        asking = false;
        if (live) timer = setTimeout(ask, next);
      }
    };
    const back = () => { if (!document.hidden) ask(); };
    ask();
    document.addEventListener("visibilitychange", back);
    return () => { live = false; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [who, settle, round]);

  useEffect(() => {
    if (!who) return undefined;
    let here = true;
    setAlerts(null);
    setDevice(null);
    api.get("/admin/api/me/alerts").then(async (d) => {
      if (!here) return;
      setAlerts(d);
      const state = await checkDevice(who, d.public_key);
      if (here) setDevice(state);
    }).catch(() => {}); // the choices say so when they're opened
    return () => { here = false; };
  }, [who]);

  // From this device's alerts (public/sw.js): will this page show a new one itself, and one was clicked.
  useEffect(() => {
    if (!who) return undefined;
    const go = (e) => {
      if (e.data?.willYouShowIt) { e.ports[0]?.postMessage(document.hasFocus() && answering.current); return; }
      if (typeof e.data?.open === "string" && e.data.open.startsWith("/admin")) navigate(e.data.open);
    };
    navigator.serviceWorker?.addEventListener("message", go);
    return () => navigator.serviceWorker?.removeEventListener("message", go);
  }, [who]);

  // Once a form is saved, left or closed, a held-back change can come in.
  useEffect(() => {
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(settle, 400); };
    window.addEventListener("saved", soon);
    window.addEventListener("popstate", soon);
    return () => { clearTimeout(t); window.removeEventListener("saved", soon); window.removeEventListener("popstate", soon); };
  }, [settle]);

  const setPref = useCallback(async (key, on) => {
    const show = (value) => setAlerts((a) => ({ ...a, prefs: { ...a.prefs, [key]: value } }));
    show(on);
    try {
      await api.put("/admin/api/me/alerts", { [key]: on });
      if (key === "sound") { if (on) chime(); } else setRound((n) => n + 1);
    } catch (e) {
      show(!on);
      throw e;
    }
  }, []);

  const switchDevice = useCallback(async (on) => {
    if (!on) { setDevice("off"); await turnOff(who); return; }
    setDevice(await turnOn(who, alerts.public_key));
  }, [who, alerts?.public_key]);

  // Something was changed from a pop-up: the page shows it, once nothing typed on it is unsaved.
  const changed = useCallback(() => { held.current = true; hushed.current = false; settle(); }, [settle]);
  const hush = useCallback(() => { hushed.current = true; setWaiting(false); }, []);
  const closePopup = useCallback((id) => setPopups((now) => now.filter((p) => p.id !== id)), []);
  const open = useCallback((item) => { markSeen([item.id]); closePopup(item.id); if (item.link) navigate(item.link); }, [markSeen, closePopup]);
  const unseen = useMemo(() => items.filter((i) => !seen.includes(i.id)), [items, seen]);

  return { unseen, markSeen, open, popups, closePopup, waiting, hush, changed, refreshNow, prefs: alerts?.prefs, setPref, device, switchDevice,
    replyName: me?.site?.reply_name, canAnswer: me?.role === "admin" || me?.permissions?.dealer !== false };
}

export const ago = (iso) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (!iso || Number.isNaN(mins)) return "";
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} hr ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export function LiveItem({ item, state }) {
  const Icon = ICONS[item.kind] || Mail;
  return (
    <>
      <span className="live-icon" aria-hidden="true"><Icon size={16} /></span>
      <span className="live-words">
        <strong>{item.title}</strong>
        <span className="live-text">{item.text}</span>
        <span className="live-when">{ago(item.at)}{state && item.state ? ` · ${item.state}` : ""}</span>
      </span>
    </>
  );
}

// Answer a website message without opening it. The same links and words as the inbox, and the same marks:
// WhatsApp makes a new enquiry "replied", and only a person confirms a reservation.
export function QuickButtons({ item, live, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const m = item.message;
  if (!m) return null;
  const phone = waNumber(m.phone);
  const mark = async (status) => {
    setBusy(true);
    try {
      const out = await api.aside(`/admin/api/dealer/inbox/${m.type}/${m.id}/state`, { status });
      window.dispatchEvent(new Event("inbox-changed"));
      live.changed();
      return out;
    } catch (e) {
      toast("error", e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    const out = await mark("confirmed");
    if (out) { toast("success", out.message); onDone(item.id); }
  };
  const replied = () => { if (live.canAnswer && m.type === "enquiry" && m.status === "new") mark("replied"); };
  const canConfirm = live.canAnswer && m.type === "reservation" && m.status === "pending";
  if (!m.phone && !canConfirm) return null;
  return (
    <div className="live-quick">
      {m.phone && <a className="btn btn-secondary btn-sm" href={`tel:${m.phone.replace(/[^+\d]/g, "")}`}><Phone size={14} /><span>Call</span></a>}
      {phone && (
        <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer" onClick={replied}
          href={`https://wa.me/${phone}?text=${encodeURIComponent(replyText(m, live.replyName))}`}><MessageCircle size={14} /><span>WhatsApp</span></a>
      )}
      {canConfirm && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={confirm}><Check size={14} /><span>Confirm</span></button>}
    </div>
  );
}

// Goes after a while, but only counts time when someone could have seen it, and never while they're on it. It stays
// under the bell.
function Popup({ item, live }) {
  const [held, setHeld] = useState(false);
  const { closePopup } = live;
  useEffect(() => {
    let t = null;
    const start = () => { clearTimeout(t); if (!document.hidden && !held) t = setTimeout(() => closePopup(item.id), SHOW_FOR); };
    start();
    document.addEventListener("visibilitychange", start);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", start); };
  }, [item.id, held, closePopup]);
  return (
    <div className="live-pop" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="live-body">
        <button type="button" className="live-open" onClick={() => live.open(item)}><LiveItem item={item} /></button>
        <QuickButtons item={item} live={live} onDone={(id) => { live.markSeen([id]); closePopup(id); }} />
      </div>
      <button type="button" className="live-close" aria-label="Dismiss" onClick={() => closePopup(item.id)}><X size={16} /></button>
    </div>
  );
}

export function LivePopups({ live }) {
  return (
    <div className="live-pops" role="status" aria-live="polite">
      {live.waiting && (
        <div className="live-pop live-held">
          <span>Something changed. This page will update when you save or leave it.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={live.refreshNow}><RefreshCw size={14} /><span>Update now</span></button>
          <button type="button" className="live-close" aria-label="Dismiss" onClick={live.hush}><X size={16} /></button>
        </div>
      )}
      {live.popups.map((p) => <Popup key={p.id} item={p} live={live} />)}
    </div>
  );
}
