import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgePoundSterling, ClipboardCheck, Flag, Mail, RefreshCw, X } from "lucide-react";
import { api } from "./api.js";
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

// Phones can't show these from an open page, so the button isn't offered there.
const CAN_NOTIFY = typeof window !== "undefined" && "Notification" in window && window.isSecureContext
  && !/Android|iPhone|iPad/i.test(navigator.userAgent);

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
  const [desktop, setDesktop] = useState("off"); // off | on | blocked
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
    if (CAN_NOTIFY) {
      const wanted = read(`live-desktop:${who}`, false);
      setDesktop(Notification.permission === "denied" ? "blocked" : wanted && Notification.permission === "granted" ? "on" : "off");
    }
    let live = true, timer = null, asking = false, known = null, stamp = null;

    const popUp = (fresh) => {
      setPopups((now) => [...fresh, ...now].slice(0, MOST_POPUPS));
      const away = document.hidden || !document.hasFocus();
      if (!CAN_NOTIFY || !away || Notification.permission !== "granted" || !read(`live-desktop:${who}`, false)) return;
      fresh.slice(0, MOST_POPUPS).forEach((item) => {
        try { // the tag stops two open tabs showing the same one twice
          const n = new Notification(item.title, { body: item.text, tag: item.id });
          n.onclick = () => { window.focus(); markSeen([item.id]); navigate(item.link); n.close(); };
        } catch { /* this browser won't show them */ }
      });
    };

    const ask = async () => {
      if (asking) return;
      asking = true;
      clearTimeout(timer);
      let next = EVERY;
      try {
        const d = await api.get("/admin/api/live");
        if (!live) return;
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
      } finally {
        asking = false;
        if (live) timer = setTimeout(ask, next);
      }
    };
    const back = () => { if (!document.hidden) ask(); };
    ask();
    document.addEventListener("visibilitychange", back);
    return () => { live = false; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [who, markSeen, settle]);

  // Once a form is saved, left or closed, a held-back change can come in.
  useEffect(() => {
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(settle, 400); };
    window.addEventListener("saved", soon);
    window.addEventListener("popstate", soon);
    return () => { clearTimeout(t); window.removeEventListener("saved", soon); window.removeEventListener("popstate", soon); };
  }, [settle]);

  const switchDesktop = useCallback(async () => {
    if (desktop === "on") { write(`live-desktop:${who}`, false); setDesktop("off"); return; }
    const answer = await Notification.requestPermission();
    write(`live-desktop:${who}`, answer === "granted");
    setDesktop(answer === "granted" ? "on" : answer === "denied" ? "blocked" : "off");
  }, [desktop, who]);

  const hush = useCallback(() => { hushed.current = true; setWaiting(false); }, []);
  const closePopup = useCallback((id) => setPopups((now) => now.filter((p) => p.id !== id)), []);
  const open = useCallback((item) => { markSeen([item.id]); closePopup(item.id); navigate(item.link); }, [markSeen, closePopup]);
  const unseen = useMemo(() => items.filter((i) => !seen.includes(i.id)), [items, seen]);

  return { unseen, markSeen, open, popups, closePopup, waiting, hush, refreshNow, desktop: CAN_NOTIFY ? desktop : null, switchDesktop };
}

export const ago = (iso) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (!iso || Number.isNaN(mins)) return "";
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} hr ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export function LiveItem({ item }) {
  const Icon = ICONS[item.kind] || Mail;
  return (
    <>
      <span className="live-icon" aria-hidden="true"><Icon size={16} /></span>
      <span className="live-words">
        <strong>{item.title}</strong>
        <span className="live-text">{item.text}</span>
        <span className="live-when">{ago(item.at)}</span>
      </span>
    </>
  );
}

// Goes after a while, but only counts time when someone could have seen it. It stays under the bell.
function Popup({ item, onOpen, onClose }) {
  useEffect(() => {
    let t = null;
    const start = () => { clearTimeout(t); if (!document.hidden) t = setTimeout(() => onClose(item.id), SHOW_FOR); };
    start();
    document.addEventListener("visibilitychange", start);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", start); };
  }, [item.id, onClose]);
  return (
    <div className="live-pop">
      <button type="button" className="live-open" onClick={() => onOpen(item)}><LiveItem item={item} /></button>
      <button type="button" className="live-close" aria-label="Dismiss" onClick={() => onClose(item.id)}><X size={16} /></button>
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
      {live.popups.map((p) => <Popup key={p.id} item={p} onOpen={live.open} onClose={live.closePopup} />)}
    </div>
  );
}
