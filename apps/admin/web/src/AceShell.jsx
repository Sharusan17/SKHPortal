import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, Building2, Ellipsis, Flag, Globe, ListChecks, Moon, Settings2, Sun, Users, X } from "lucide-react";
import aceMark from "./assets/ace-mark.png";
import { brandOf, currentTheme, setTheme } from "./brand.js";
import Reminders from "./components/Reminders.jsx";
import TopSearch from "./components/TopSearch.jsx";
import { shortDate } from "./format.js";
import { navigate } from "./router.js";

const PHONE = "(max-width: 860px)"; // as in ace.css
function usePhone() {
  const [on, setOn] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const m = window.matchMedia(PHONE);
    const change = () => setOn(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  return on;
}

// The four pages kept in the bar along the bottom of a phone, with names short enough to fit. The rest
// are under More; someone who can't open one of these gets the next page they can.
const PHONE_FIRST = ["dealer", "inbox", "stock", "jobs", "home", "expenses", "bank", "return"];
const PHONE_LABEL = { inbox: "Inbox", expenses: "Expenses", stock: "Stock" };
function phoneNav(nav) {
  if (nav.length <= 5) return [nav, []];
  const first = [...nav.filter((p) => PHONE_FIRST.includes(p.id)), ...nav.filter((p) => !PHONE_FIRST.includes(p.id))].slice(0, 4);
  return [first, nav.filter((p) => !first.includes(p))];
}

// ACE's own frame round every page: an icon menu on the left (a bar along the bottom on a
// phone) and a top bar with everything the other sidebar holds. App.jsx decides what may be shown.
//   nav       the pages in the menu: [{ id, label, icon, count, countLabel }]
//   sides     { key: { label, home } }, side: the one showing
//   dealerMenu  what the Dealer button opens: [{ id, label, text, icon, count }], or null for a plain button
//   kinds     [[kind, label]] of period to offer
//   status    this quarter's badge; checklist: the quarter checklist (admins), either may be null
export default function AceShell({ page, active, nav, sides, side, dealerMenu, business, period, periods, kinds, setPeriodId, status, checklist,
  me, isAdmin, showWebsite, search, setSearch, children }) {
  const name = business.trading_name || business.company_name;
  const logo = brandOf("ace");
  const phone = usePhone();
  const [sheet, setSheet] = useState(null); // on a phone: "pages" (More) or "tools"
  const [bar, rest] = phone ? phoneNav(nav) : [nav, []];
  useEffect(() => { setSheet(null); }, [page, phone]);
  const [theme, setMode] = useState(currentTheme);
  const swap = () => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); setMode(next); };
  const top = (id, label, title, Icon, extra) => (
    <a href={`/admin/${id}`} className={`icon-square top-link ${page === id ? "active" : ""}`} aria-label={label} title={title}
      aria-current={page === id ? "page" : undefined}>
      <Icon size={18} />{extra}
    </a>
  );
  const flags = me.flags || {};
  const link = (p, label = p.label) => (
    <a key={p.id} href={`/admin/${p.id}`} className={active === p.id ? "active" : ""} aria-current={active === p.id ? "page" : undefined}
      onClick={() => setSheet(null)}>
      <p.icon size={20} aria-hidden="true" />
      <span>{label}</span>
      {p.count > 0 && <span className="n" aria-label={p.countLabel}>{p.count}</span>}
    </a>
  );
  const waiting = rest.reduce((n, p) => n + (p.count || 0), 0);
  const underMore = rest.some((p) => p.id === active);
  const tools = [
    { id: "flags", label: "Flags", icon: Flag, count: flags.waiting, countLabel: `${flags.waiting} waiting on you` },
    { id: "users", label: isAdmin ? "Users and your account" : "Your account", icon: Users },
    ...(isAdmin ? [{ id: "business", label: "Business", icon: Building2 }] : []),
    ...(showWebsite ? [{ id: "website", label: "Website", icon: Globe }] : []),
  ].map((t) => ({ ...t, active: page === t.id }));
  return (
    <div className="ace-shell">
      <aside className="ace-rail">
        <a href={sides[side].home} className="ace-logo" aria-label={`${name}, home`}>
          <img src={logo.logo} alt="" width={logo.width} height={logo.height} />
        </a>
        <nav className="ace-nav" aria-label="Main">
          {bar.map((p) => link(p, phone ? PHONE_LABEL[p.id] : undefined))}
          {rest.length > 0 && (
            <button type="button" className={underMore ? "active" : ""} aria-haspopup="dialog" aria-expanded={sheet === "pages"} onClick={() => setSheet("pages")}>
              <Ellipsis size={20} aria-hidden="true" />
              <span>More</span>
              {waiting > 0 && <span className="n" aria-label={`${waiting} waiting`}>{waiting}</span>}
            </button>
          )}
        </nav>
        <ThemeButton theme={theme} onClick={swap} className="ace-mode" text />
      </aside>
      <div className="ace-body">
        <div className="ace-top-bar">
          {phone && <a href={sides[side].home} className="ace-phone-logo" aria-label={`${name}, home`}><img src={(theme === "light" && logo.logoLight) || logo.logo} alt="" width={logo.width} height={logo.height} /></a>}
          <div className="ace-side" role="group" aria-label="Choose side">
            {Object.entries(sides).map(([key, s]) => key === "dealer" && dealerMenu ? (
              <DealerMenu key={key} label={s.label} on={side === key} page={page} items={dealerMenu} />
            ) : (
              <button key={key} type="button" className={side === key ? "active" : ""} aria-pressed={side === key}
                onClick={() => { if (side !== key) navigate(s.home); }}>{s.label}</button>
            ))}
          </div>
          <TopSearch value={search} onChange={setSearch} />
          <div className="ace-period">
            <span className="ace-pick">
              <select value={period.id} onChange={(e) => setPeriodId(e.target.value)} aria-label="Period">
                {kinds.map(([k, label]) => (
                  <optgroup key={k} label={label}>
                    {periods.options[k].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </optgroup>
                ))}
              </select>
              {/* On a phone the dates are drawn small over the box: a box with small text of its own makes an iPhone zoom in. */}
              {phone && <span className="ace-pick-text" aria-hidden="true">{period.label}<ChevronsUpDown size={14} /></span>}
            </span>
            <PeriodInfo business={business} name={name} period={period} status={status} checklist={checklist} />
          </div>
          <div className="ace-tools">
            {!phone && top("flags", flags.waiting ? `Flags, ${flags.waiting} waiting on you` : "Flags",
              flags.waiting ? `${flags.waiting} waiting on you` : `${flags.open || 0} open flags`, Flag,
              (flags.waiting > 0 || flags.open > 0) && (
                <span className={`top-count ${flags.waiting > 0 ? "" : "top-count-quiet"}`}>{flags.waiting > 0 ? flags.waiting : flags.open}</span>
              ))}
            <Reminders />
            {phone && (
              <button type="button" className={`icon-square top-link ${tools.some((t) => t.active) ? "active" : ""}`} aria-haspopup="dialog" aria-expanded={sheet === "tools"}
                aria-label={flags.waiting ? `Settings and more, ${flags.waiting} flags waiting on you` : "Settings and more"} onClick={() => setSheet("tools")}>
                <Settings2 size={18} />
                {flags.waiting > 0 && <span className="top-count">{flags.waiting}</span>}
              </button>
            )}
            {!phone && top("users", isAdmin ? "Users and your account" : "Your account", isAdmin ? "Users and your account" : "Your account", Users)}
            {!phone && isAdmin && top("business", "Business", "Business", Building2)}
            {!phone && showWebsite && (
              <a href="/admin/website" className={`icon-square top-link ace-top ${page === "website" ? "active" : ""}`}
                aria-label="Website" title="Website: settings and preview" aria-current={page === "website" ? "page" : undefined}>
                <img src={aceMark} alt="" width={42} height={42} />
              </a>
            )}
          </div>
        </div>
        {children}
      </div>
      {sheet && (
        <Sheet title={sheet === "pages" ? `More in ${sides[side].label}` : "Settings and more"} onClose={() => setSheet(null)}>
          {sheet === "pages" ? <nav className="ace-sheet-grid" aria-label="More pages">{rest.map((p) => link(p))}</nav> : (
            <div className="ace-sheet-list">
              {tools.map((t) => (
                <a key={t.id} href={`/admin/${t.id}`} className={t.active ? "active" : ""} aria-current={t.active ? "page" : undefined} onClick={() => setSheet(null)}>
                  <t.icon size={20} aria-hidden="true" /><span>{t.label}</span>{t.count > 0 && <span className="n" aria-label={t.countLabel}>{t.count}</span>}
                </a>
              ))}
              <ThemeButton theme={theme} onClick={swap} text />
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

// Dealer in the top bar: a button that opens a short list, the showroom and Autocare. Escape, a click outside and
// picking one close it; the arrow keys move through it.
function DealerMenu({ label, on, page, items }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const byKey = useRef(false); // opened from the keyboard: start on the first one
  const current = on ? (items.find((i) => i.id === page) || items[0]).id : null;
  const waiting = items.reduce((n, i) => n + (i.count || 0), 0);
  useEffect(() => { setOpen(false); }, [page]);
  useEffect(() => {
    if (!open) return undefined;
    if (byKey.current) box.current.querySelector(".ace-dd-list a")?.focus();
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const keys = (e) => {
    if (e.key === "Escape" && open) { setOpen(false); box.current.querySelector("button").focus(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) { byKey.current = true; setOpen(true); return; }
    const all = [...box.current.querySelectorAll(".ace-dd-list a")];
    all[(all.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length].focus();
  };
  return (
    <div className="ace-dd" ref={box} onKeyDown={keys} onBlur={(e) => { if (e.relatedTarget && !box.current.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className={on ? "active" : ""} aria-expanded={open} aria-controls="dealer-menu"
        aria-label={waiting ? `${label}, ${waiting} new Autocare bookings` : undefined} onClick={(e) => { byKey.current = e.detail === 0; setOpen(!open); }}>
        {label}<ChevronDown size={16} aria-hidden="true" />
        {waiting > 0 && <span className="ace-dd-dot" aria-hidden="true" />}
      </button>
      {open && (
        <nav className="ace-dd-list" id="dealer-menu" aria-label={label}>
          {items.map((i) => (
            <a key={i.id} href={`/admin/${i.id}`} className={current === i.id ? "active" : ""} aria-current={page === i.id ? "page" : undefined} onClick={() => setOpen(false)}>
              <span className="ic"><i.icon size={20} aria-hidden="true" /></span>
              <span><b>{i.label}</b><small>{i.text}</small></span>
              {i.count > 0 ? <em aria-label={`${i.count} new`}>{i.count}</em> : current === i.id && <Check size={18} aria-hidden="true" />}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

// A panel that comes up from the bottom of a phone. Escape, the X, a tap outside and picking a page close it.
function Sheet({ title, onClose, children }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    box.current.focus();
    const key = (e) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const all = [...box.current.querySelectorAll("a[href], button")], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === all[0] || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); all[0].focus(); }
    };
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = scroll; before?.focus?.(); };
  }, []);
  return (
    <>
      <div className="drawer-back" onClick={onClose} aria-hidden="true" />
      <section className="ace-sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <header><h2>{title}</h2><button type="button" className="icon-square" aria-label="Close" onClick={onClose}><X size={18} /></button></header>
        {children}
      </section>
    </>
  );
}

// Dark or light. At the foot of the menu on a computer; under Settings and more on a phone.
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
