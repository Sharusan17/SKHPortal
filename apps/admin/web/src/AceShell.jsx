import { useEffect, useRef, useState } from "react";
import { Building2, Flag, ListChecks, Moon, Search, Sun, Users } from "lucide-react";
import aceMark from "./assets/ace-mark.png";
import { brandOf, currentTheme, setTheme } from "./brand.js";
import Reminders from "./components/Reminders.jsx";
import { shortDate } from "./format.js";
import { navigate } from "./router.js";

// ACE's own frame round every page: an icon menu on the left (a sliding bar along the bottom on a
// phone) and a top bar with everything the other sidebar holds. App.jsx decides what may be shown.
//   nav       the pages in the menu: [{ id, label, icon, count, countLabel }]
//   sides     { key: { label, home } }, side: the one showing
//   kinds     [[kind, label]] of period to offer
//   status    this quarter's badge; checklist: the quarter checklist (admins), either may be null
export default function AceShell({ page, active, nav, sides, side, business, period, periods, kinds, setPeriodId, status, checklist,
  me, isAdmin, showWebsite, search, setSearch, children }) {
  const name = business.trading_name || business.company_name;
  const logo = brandOf("ace");
  const rail = useRef(null);
  const [theme, setMode] = useState(currentTheme);
  const swap = () => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); setMode(next); };
  // The bottom bar on a phone slides sideways: bring the page you're on into view.
  useEffect(() => {
    const el = rail.current, on = el?.querySelector(".active");
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [active, side]);
  const top = (id, label, title, Icon, extra) => (
    <a href={`/admin/${id}`} className={`icon-square top-link ${page === id ? "active" : ""}`} aria-label={label} title={title}
      aria-current={page === id ? "page" : undefined}>
      <Icon size={18} />{extra}
    </a>
  );
  const flags = me.flags || {};
  return (
    <div className="ace-shell">
      <aside className="ace-rail" ref={rail}>
        <a href={sides[side].home} className="ace-logo" aria-label={`${name}, home`}>
          <img src={logo.logo} alt="" width={logo.width} height={logo.height} />
        </a>
        <nav className="ace-nav" aria-label="Main">
          {nav.map((p) => (
            <a key={p.id} href={`/admin/${p.id}`} className={active === p.id ? "active" : ""} aria-current={active === p.id ? "page" : undefined}>
              <p.icon size={20} aria-hidden="true" />
              <span>{p.label}</span>
              {p.count > 0 && <span className="n" aria-label={p.countLabel}>{p.count}</span>}
            </a>
          ))}
        </nav>
        <ThemeButton theme={theme} onClick={swap} className="ace-mode" text />
      </aside>
      <div className="ace-body">
        <div className="ace-top-bar">
          <div className="ace-side" role="group" aria-label="Choose side">
            {Object.entries(sides).map(([key, s]) => (
              <button key={key} type="button" className={side === key ? "active" : ""} aria-pressed={side === key}
                onClick={() => { if (side !== key) navigate(s.home); }}>{s.label}</button>
            ))}
          </div>
          <label className="search">
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
          </label>
          <div className="ace-period">
            <select value={period.id} onChange={(e) => setPeriodId(e.target.value)} aria-label="Period">
              {kinds.map(([k, label]) => (
                <optgroup key={k} label={label}>
                  {periods.options[k].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </optgroup>
              ))}
            </select>
            <PeriodInfo business={business} name={name} period={period} status={status} checklist={checklist} />
          </div>
          <div className="ace-tools">
            <ThemeButton theme={theme} onClick={swap} className="icon-square ace-mode-top" />
            {top("flags", flags.waiting ? `Flags, ${flags.waiting} waiting on you` : "Flags",
              flags.waiting ? `${flags.waiting} waiting on you` : `${flags.open || 0} open flags`, Flag,
              (flags.waiting > 0 || flags.open > 0) && (
                <span className={`top-count ${flags.waiting > 0 ? "" : "top-count-quiet"}`}>{flags.waiting > 0 ? flags.waiting : flags.open}</span>
              ))}
            <Reminders />
            {top("users", isAdmin ? "Users and your account" : "Your account", isAdmin ? "Users and your account" : "Your account", Users)}
            {isAdmin && top("business", "Business", "Business", Building2)}
            {showWebsite && (
              <a href="/admin/website" className={`icon-square top-link ace-top ${page === "website" ? "active" : ""}`}
                aria-label="Website" title="Website: settings and preview" aria-current={page === "website" ? "page" : undefined}>
                <img src={aceMark} alt="" width={42} height={42} />
              </a>
            )}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

// Dark or light. At the foot of the menu on a computer; in the top bar on a phone, where the menu slides.
function ThemeButton({ theme, onClick, className, text }) {
  const next = theme === "dark" ? "light" : "dark";
  const label = `Switch to ${next} mode`;
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={onClick}>
      <Icon size={text ? 20 : 18} aria-hidden="true" />{text && <span>{next === "light" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}

// The company, its VAT number, the picked dates and the quarter's checklist.
function PeriodInfo({ business, name, period, status, checklist }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box}>
      <button type="button" className="icon-square" aria-label="Company, dates and checklist" title="Company, dates and checklist"
        aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <ListChecks size={18} />
      </button>
      {open && (
        <div className="ace-info" role="dialog" aria-label="Company, dates and checklist">
          <div>
            <strong>{business.company_name || name}</strong>
            <span className="muted">VAT {business.vrn_formatted}</span>
          </div>
          <div>
            <strong>{period.label}</strong>
            <span className="muted">{shortDate(period.start)} to {shortDate(period.end)}</span>
            {status && <div>{status}</div>}
          </div>
          {checklist && <div>{checklist}</div>}
        </div>
      )}
    </div>
  );
}
