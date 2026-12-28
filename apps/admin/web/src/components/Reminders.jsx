import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Bell, CheckCircle2, Clock } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { IconButton, useLoad } from "./ui.jsx";
import { navigate } from "../router.js";
import { LiveItem, QuickButtons } from "../live.jsx";
import { AlertChoices, AlertHistory } from "./Alerts.jsx";

// The bell in the top bar: what's new since it was last opened (live.jsx), then what needs attention (/api/reminders).
export default function Reminders() {
  const { version, live } = useApp();
  const { data } = useLoad(() => api.get("/admin/api/reminders"), [version]);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const items = data || [];
  const [shown, setShown] = useState([]); // what was new when the bell was opened
  const [tab, setTab] = useState("now");
  const fresh = live.unseen;
  const count = items.length + fresh.length;
  const overdue = items.filter((r) => r.level === "overdue").length;

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  // Anything arriving while the list is open joins it; being on the list counts as seen.
  useEffect(() => {
    if (!open || !fresh.length) return;
    setShown((s) => [...fresh.filter((f) => !s.some((x) => x.id === f.id)), ...s]);
    live.markSeen(fresh.map((f) => f.id));
    fresh.forEach((f) => live.closePopup(f.id));
  }, [open, fresh, live]);
  const toggle = () => { if (!open) { setShown([]); setTab("now"); } setOpen((o) => !o); };

  const go = (link) => { setOpen(false); navigate(link.replace(/^#/, "/admin")); };

  return (
    <div className="reminders" ref={box}>
      <IconButton icon={Bell} label={fresh.length ? `Notifications: ${fresh.length} new` : items.length ? `Reminders: ${items.length}` : "Notifications"}
        aria-expanded={open} onClick={toggle} />
      {count > 0 && (
        <span className={`reminders-count ${overdue || fresh.length ? "is-overdue" : ""}`} aria-hidden="true">{count}</span>
      )}
      {open && (
        <div className="reminders-panel" role="dialog" aria-label="Notifications and reminders">
          <div className="live-tabs" role="tablist" aria-label="Notifications">
            {[["now", "Now"], ["history", "History"], ["choices", "Settings"]].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          {tab === "history" && <AlertHistory onOpen={(f) => { setOpen(false); live.open(f); }} />}
          {tab === "choices" && <AlertChoices live={live} />}
          {tab === "now" && <>
          {shown.length > 0 && (
            <>
              <div className="reminders-head"><strong>New</strong></div>
              <ul className="live-list">
                {shown.map((f) => (
                  <li key={f.id}><button type="button" onClick={() => { setOpen(false); live.open(f); }}><LiveItem item={f} /></button>
                    <QuickButtons item={f} live={live} onDone={(id) => setShown((s) => s.filter((x) => x.id !== id))} /></li>
                ))}
              </ul>
            </>
          )}
          <div className="reminders-head">
            <strong>Reminders</strong>
            <span className="small muted">{items.length ? `${overdue} overdue · ${items.length - overdue} coming up` : ""}</span>
          </div>
          {items.length === 0 ? (
            <div className="reminders-empty"><CheckCircle2 size={18} /> Nothing needs attention</div>
          ) : (
            <ul className="reminders-list">
              {items.map((r, i) => (
                <li key={`${r.kind}-${i}`}>
                  <button type="button" onClick={() => go(r.link)}>
                    {r.level === "overdue"
                      ? <AlertTriangle size={16} className="rem-icon is-overdue" />
                      : <Clock size={16} className="rem-icon" />}
                    <span>{r.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          </>}
        </div>
      )}
      <style>{`
        .reminders { position: relative; }
        .reminders-count { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 5px;
          border-radius: 999px; background: var(--ink); color: var(--on-ink, #fff); font-size: 11px; font-weight: 600;
          display: grid; place-items: center; pointer-events: none; }
        .reminders-count.is-overdue { background: var(--red); }
        .reminders-panel { position: absolute; right: 0; top: calc(100% + 8px); width: min(380px, calc(100vw - 32px));
          max-height: 70vh; overflow-y: auto; background: var(--surface); border: 1px solid var(--border);
          border-radius: var(--radius); box-shadow: var(--shadow-lg); z-index: 30; padding: 8px; }
        .reminders-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding: 8px 10px; }
        .reminders-list { list-style: none; margin: 0; padding: 0; }
        .reminders-list button { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: left;
          background: none; border: 0; padding: 10px; border-radius: 10px; font: inherit; font-size: 13px;
          color: var(--ink); cursor: pointer; }
        .reminders-list button:hover { background: var(--panel); }
        .rem-icon { flex: none; margin-top: 1px; color: var(--orange); }
        .rem-icon.is-overdue { color: var(--red); }
        .reminders-empty { display: flex; gap: 8px; align-items: center; padding: 12px 10px; color: var(--green); font-size: 14px; }
      `}</style>
    </div>
  );
}
