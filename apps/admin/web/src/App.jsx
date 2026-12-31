import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2, CalendarClock, CalendarCheck, CalendarX, CheckCircle2, Circle, Car, ArrowLeftRight,
  BarChart3, Calculator, ClipboardCheck, Flag, Globe, HandCoins, PoundSterling, LayoutDashboard, LayoutGrid, Loader2, Menu, X, Wallet,
  ReceiptPoundSterling, ReceiptText, ClipboardList, ShieldCheck, Sparkles, Truck, Users, Wrench, Inbox,
} from "lucide-react";
import { api, setBusiness as showBusiness } from "./api.js";
import { brandOf, wearBrand } from "./brand.js";
import aceMark from "./assets/ace-mark.png";
import { Badge, Select, useLoad } from "./components/ui.jsx";
import AceShell from "./AceShell.jsx";
import { LivePopups, useLive } from "./live.jsx";
import { AppCtx } from "./context.js";
import { currentPage, interceptLinks, navigate } from "./router.js";
import { plural, shortDate } from "./format.js";
import HomePage from "./pages/HomePage.jsx";
import ReturnPage from "./pages/ReturnPage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import StockPage from "./pages/StockPage.jsx";
import InvoicesPage from "./pages/InvoicesPage.jsx";
import BankPage from "./pages/BankPage.jsx";
import ExpensesPage from "./pages/ExpensesPage.jsx";
import ExpensePage from "./pages/ExpensePage.jsx";
import FlagsPage from "./pages/FlagsPage.jsx";
import CarPage from "./pages/CarPage.jsx";
import SoldCarPage from "./pages/dealer/SoldCarPage.jsx";
import Reminders from "./components/Reminders.jsx";
import TopSearch from "./components/TopSearch.jsx";
import BusinessPage, { BusinessForm } from "./pages/BusinessPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import UsersPage from "./pages/UsersPage.jsx";
import MarketerPage from "./pages/MarketerPage.jsx";
import ApprovalsPage from "./pages/ApprovalsPage.jsx";
import DealerHomePage from "./pages/dealer/DealerHomePage.jsx";
import BuyPage from "./pages/dealer/BuyPage.jsx";
import CustomersPage from "./pages/dealer/CustomersPage.jsx";
import DeliveriesPage from "./pages/dealer/DeliveriesPage.jsx";
import AftersalesPage from "./pages/dealer/AftersalesPage.jsx";
import AutocarePage from "./pages/dealer/AutocarePage.jsx";
import InboxPage from "./pages/dealer/InboxPage.jsx";
import WebsitePage from "./pages/dealer/WebsitePage.jsx";
import JobsPage from "./pages/dealer/JobsPage.jsx";
import CustomerPage from "./pages/dealer/CustomerPage.jsx";
import InvestmentsPage from "./pages/dealer/InvestmentsPage.jsx";

// The two sides of the sidebar switch, Account and Dealer. Account is the website as it was; Dealer is the
// showroom tools. Each side has its own pages and its own home.
const ACCOUNTS_PAGES = [
  { id: "home", label: "Home", icon: LayoutDashboard, Component: HomePage },
  { id: "expenses", label: "Add Expenses", icon: Wallet, Component: ExpensesPage },
  { id: "bank", label: "Bank", icon: ArrowLeftRight, Component: BankPage },
  { id: "return", label: "VAT Return", icon: ReceiptText, Component: ReturnPage },
  { id: "reports", label: "Reports", icon: BarChart3, Component: ReportsPage },
  { id: "invest", label: "Investments", icon: HandCoins, Component: InvestmentsPage }, // admins only
  { id: "approvals", label: "Approvals", icon: ClipboardCheck, Component: ApprovalsPage },
];

const DEALER_PAGES = [
  { id: "dealer", label: "Home", icon: LayoutGrid, Component: DealerHomePage },
  { id: "inbox", label: "Website Inbox", icon: Inbox, Component: InboxPage },
  // Website settings: opened from the logo (or globe) in the top bar, not listed in the sidebar.
  { id: "website", label: "Website", icon: Globe, Component: WebsitePage, hidden: true },
  { id: "stock", label: "Stock Book", icon: Car, Component: StockPage },
  { id: "invoices", label: "Create Invoice", icon: ReceiptPoundSterling, Component: InvoicesPage },
  { id: "buy", label: "Cars to Buy", icon: Calculator, Component: BuyPage },
  { id: "jobs", label: "Jobs", icon: ClipboardList, Component: JobsPage, aceOnly: true },
  { id: "customers", label: "Customers", icon: Users, Component: CustomersPage },
  { id: "deliveries", label: "Deliveries", icon: Truck, Component: DeliveriesPage },
  { id: "aftersales", label: "Services and MOT", icon: Wrench, Component: AftersalesPage },
  // ACE Autocare: opened from the list under Dealer in the top bar, not listed in the sidebar.
  { id: "autocare", label: "Autocare", icon: Sparkles, Component: AutocarePage, aceOnly: true, hidden: true },
];

const SIDES = {
  accounts: { label: "Account", sub: "Books and VAT", icon: PoundSterling, home: "/admin/home", pages: ACCOUNTS_PAGES },
  dealer: { label: "Dealer", sub: "Cars and customers", icon: Car, home: "/admin/dealer", pages: DEALER_PAGES },
};

// One customer's own page (ACE only). The code in the address stands for them; it isn't their name or email.
const CUSTOMER = /^customer\/[0-9a-f]{16}$/;

// Which side a page belongs to; null for the pages reached from the top bar (business, users, flags).
function sideOfPage(id) {
  if (CUSTOMER.test(id)) return "dealer";
  if (/^(sold-)?car\/\d+$/.test(id)) return "dealer"; // one car's own page, under the Stock Book
  if (/^expense\/\d+$/.test(id) || /^flag\/\d+$/.test(id)) return "accounts";
  if (DEALER_PAGES.some((p) => p.id === id)) return "dealer";
  if (ACCOUNTS_PAGES.some((p) => p.id === id)) return "accounts";
  return null;
}

// The last side used, kept per browser. A page on neither side (business, users, flags) keeps it.
function readStoredSide() {
  try {
    return localStorage.getItem("admin-side") === "dealer" ? "dealer" : "accounts";
  } catch {
    return "accounts";
  }
}

function writeStoredSide(side) {
  try { localStorage.setItem("admin-side", side); } catch { /* storage unavailable */ }
}

// Reached from the icons beside the bell (Building: the business; People: your account, and users
// for admins), not the sidebar.
const TOP_PAGES = [
  { id: "business", label: "Business", icon: Building2, Component: BusinessPage },
  { id: "users", label: "Users", icon: Users, Component: UsersPage },
  { id: "flags", label: "Flags", icon: Flag, Component: FlagsPage },
];

// The pages this person may open: everything for an admin, the server's list for a user. Some pages are only ACE's.
const ACE_ONLY = DEALER_PAGES.filter((p) => p.aceOnly).map((p) => p.id);
const allowed = (me, id) => (me.site?.business === "ace" || !ACE_ONLY.includes(id)) && (!me.pages || me.pages.includes(id) || id === "approvals" || id === "users");

const DEFAULT_PAGE = "home";

// The page from the address (/admin/stock -> "stock"); links inside the app don't reload it.
function usePathPage() {
  const read = () => {
    const id = currentPage();
    if (/^(sold-)?car\/\d+$/.test(id)) return id; // one car's own page, under the Stock book
    if (CUSTOMER.test(id)) return id;
    if (/^expense\/\d+$/.test(id)) return id; // one expense's own page, under Expenses
    return [...ACCOUNTS_PAGES, ...DEALER_PAGES, ...TOP_PAGES].some((p) => p.id === id) ? id : DEFAULT_PAGE;
  };
  const [page, setPage] = useState(read);
  useEffect(() => {
    const on = () => { setPage(read()); window.scrollTo(0, 0); };
    window.addEventListener("popstate", on);
    const stop = interceptLinks();
    return () => { window.removeEventListener("popstate", on); stop(); };
  }, []);
  return page;
}

const STATUS = {
  filed: { tone: "green", icon: CalendarCheck, text: (q) => `Filed ${shortDate(q.filed_on)}` },
  in_progress: { tone: "blue", icon: CalendarClock, text: () => "In progress" },
  due: { tone: "orange", icon: CalendarClock, text: (q) => `Filing due ${shortDate(q.deadline)}` },
  overdue: { tone: "gray", icon: CalendarX, text: (q) => `Deadline was ${shortDate(q.deadline)}` },
};

export function QuarterStatus({ quarter }) {
  const s = STATUS[quarter.status];
  return <Badge tone={s.tone} icon={s.icon}>{s.text(quarter)}</Badge>;
}

function Checklist({ quarter, version }) {
  const { data } = useLoad(() => api.get("/admin/api/return", { q: quarter.id }), [quarter.id, version]);
  if (!data) return null;
  const p = data.progress;
  const items = [
    [p.total > 0, `${plural(p.total, "bank transaction")} imported`],
    [p.total > 0 && p.categorised === p.total, `${p.categorised} of ${p.total} categorised`],
    [p.receipts_attached === p.receipts_needed, `${p.receipts_attached} of ${p.receipts_needed} VAT receipts attached`],
    [!data.warnings.length, data.warnings.length ? `${plural(data.warnings.length, "issue")} to check` : "No issues"],
  ];
  return (
    <ul className="checklist">
      {items.map(([ok, text]) => (
        <li key={text}>
          {ok ? <CheckCircle2 size={16} className="ok" /> : <Circle size={16} className="todo" />}
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

// The business's own logo. One without a built-in look shows the logo uploaded on the Business page,
// or its name. (The uploaded one goes on invoices, and is usually drawn for white paper.)
function SidebarLogo({ name, hasLogo, brand }) {
  const [failed, setFailed] = useState(false);
  if (brand) {
    return (
      <a href="/admin/home" className="side-logo" aria-label={`${name}, home`}>
        <img src={brand.logo} alt={name} width={brand.width} height={brand.height} />
      </a>
    );
  }
  if (!hasLogo || failed) return <div className="wordmark">{name}</div>;
  return (
    <a href="/admin/home" className="side-logo" aria-label={`${name}, home`}>
      <img src="/admin/api/logo" alt={name} onError={() => setFailed(true)} />
    </a>
  );
}

const KIND_SHORT = { quarter: "Quarter", year: "Year", tax_year: "Tax year", financial_year: "Fin. year", all: "All time" };

// Open jobs or new website messages, for the number in the menu. Checked every minute and after any change.
const useInboxCount = (on) => useOpenCount(on, "inbox");
function useOpenCount(on, what, kind) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    const load = () => api.get(`/admin/api/dealer/${what}/count`).then((d) => live && setN((kind ? d.by_kind?.[kind] : d.open) || 0)).catch(() => {});
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    window.addEventListener(`${what}-changed`, load);
    return () => { live = false; clearInterval(t); window.removeEventListener(`${what}-changed`, load); };
  }, [on, what, kind]);
  return n;
}

// ACE's admin has its own frame (AceShell); what goes in it is decided here, as for the Sidebar.
function AceFrame({ active, side, quarter, periods, period, version, me, ...rest }) {
  const inboxCount = useInboxCount(side === "dealer" && allowed(me, "inbox"));
  const jobCount = useOpenCount(side === "dealer" && allowed(me, "jobs"), "jobs");
  const care = allowed(me, "autocare");
  const careCount = useOpenCount(care, "inbox", "autocare");
  const isAdmin = me.role === "admin";
  const nav = SIDES[side].pages.filter((p) => !p.hidden && allowed(me, p.id)).map((p) => ({
    id: p.id, icon: p.icon, label: p.id === "approvals" && !isAdmin ? "My requests" : p.label,
    ...(p.id === "inbox" ? { count: inboxCount, countLabel: `${inboxCount} new` } : {}),
    ...(p.id === "jobs" ? { count: jobCount, countLabel: `${jobCount} open` } : {}),
    ...(p.id === "approvals" ? { count: me.pending_requests, countLabel: `${me.pending_requests} waiting` } : {}),
  }));
  return (
    <AceShell {...rest} active={active} nav={nav} sides={SIDES} side={side} dealerMenu={care ? [
      { id: "dealer", label: "Showroom", text: "Cars, customers and invoices", icon: Car },
      { id: "autocare", label: "Autocare", text: "Bookings for customers' cars", icon: Sparkles, count: careCount },
    ] : null} period={period} periods={periods} me={me} isAdmin={isAdmin}
      kinds={Object.entries(KIND_SHORT).filter(([k]) => (periods.options[k] || []).length)}
      status={period.kind === "quarter" ? <QuarterStatus quarter={quarter} /> : null}
      checklist={isAdmin ? <><strong>Checklist · {quarter.label}</strong><Checklist quarter={quarter} version={version} /></> : null}
      showWebsite={allowed(me, "website")} />
  );
}

function Sidebar({ page, side, business, quarter, period, periods, setPeriodId, version, me, open = false, onClose }) {
  const inboxCount = useInboxCount(side === "dealer" && allowed(me, "inbox"));
  const isAdmin = me.role === "admin";
  const navPages = SIDES[side].pages;
  const name = business.trading_name || business.company_name;
  const kinds = Object.keys(KIND_SHORT).filter((k) => (periods.options[k] || []).length);
  const options = periods.options[period.kind] || [];
  // On a phone the sidebar is a drawer: the menu button in the top bar slides it in.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <>
    {open && <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />}
    <aside className={`sidebar ${open ? "open" : ""}`} id="main-menu">
      <button type="button" className="icon-square drawer-close" aria-label="Close menu" onClick={onClose}>
        <X size={18} />
      </button>
      <SidebarLogo name={name} hasLogo={business.has_logo} brand={brandOf(me.site?.business)} />

      <div className="biz-card">
        <div className="biz-text">
          <div className="biz-name">{business.company_name || name}</div>
          <div className="biz-vrn">VAT {business.vrn_formatted}</div>
        </div>
      </div>

      <SideSwitch side={side} />

      <nav className="nav" aria-label="Main">
        {navPages.filter((p) => !p.hidden && allowed(me, p.id)).map((p) => (
          <a key={p.id} href={`/admin/${p.id}`} className={page === p.id ? "active" : ""}
            aria-current={page === p.id ? "page" : undefined}>
            <p.icon size={18} />
            <span>{p.id === "approvals" && !isAdmin ? "My requests" : p.label}</span>
            {p.id === "inbox" && inboxCount > 0 && (
              <span className="nav-count" aria-label={`${inboxCount} new`}>{inboxCount}</span>
            )}
            {p.id === "approvals" && me.pending_requests > 0 && (
              <span className="nav-count" aria-label={`${me.pending_requests} waiting`}>{me.pending_requests}</span>
            )}
          </a>
        ))}
      </nav>

      {/* On a phone the top bar has room for search and the bell only, so its other pages are here. */}
      <nav className="nav nav-more" aria-label="Settings and more">
        {[["flags", "Flags", Flag], ["users", isAdmin ? "Users and your account" : "Your account", Users],
          ...(isAdmin ? [["business", "Business", Building2]] : []), ...(allowed(me, "website") ? [["website", "Website", Globe]] : [])].map(([id, label, Icon]) => (
          <a key={id} href={`/admin/${id}`} className={page === id ? "active" : ""} aria-current={page === id ? "page" : undefined}>
            <Icon size={18} /><span>{label}</span>
            {id === "flags" && me.flags?.waiting > 0 && <span className="nav-count" aria-label={`${me.flags.waiting} waiting on you`}>{me.flags.waiting}</span>}
          </a>
        ))}
      </nav>

      <div className="side-block">
        <div className="side-section">
          <span className="side-label">Period</span>
          <div className="period-kinds" role="tablist" aria-label="Period type">
            {kinds.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={period.kind === k}
                className={period.kind === k ? "active" : ""}
                onClick={() => setPeriodId(periods.options[k][0].id)}>{KIND_SHORT[k]}</button>
            ))}
          </div>
          {period.kind !== "all" && (
            <Select id="period-pick" value={period.id} onChange={setPeriodId} className="input side-select"
              aria-label={KIND_SHORT[period.kind]} options={options.map((o) => ({ value: o.id, label: o.label }))} />
          )}
          <div className="side-dates">{shortDate(period.start)} to {shortDate(period.end)}</div>
          {period.kind === "quarter" && <div><QuarterStatus quarter={quarter} /></div>}
        </div>

        {isAdmin && (
          <div className="side-section">
            <div className="side-label">Checklist · {quarter.label}</div>
            <Checklist quarter={quarter} version={version} />
          </div>
        )}
      </div>

    </aside>
    </>
  );
}

// The two sides of the app as one slim toggle, in the sidebar's own style: the side you're on
// stands out. `compact` is the top-bar copy shown on phones, where the sidebar is tucked away.
function SideSwitch({ side, compact = false }) {
  return (
    <div className={`side-switch ${compact ? "is-compact" : ""}`} role="group" aria-label="Choose side">
      {Object.entries(SIDES).map(([key, s]) => (
        <button key={key} type="button" className={side === key ? "active" : ""}
          aria-pressed={side === key} onClick={() => { if (side !== key) navigate(s.home); }}>
          <s.icon size={16} aria-hidden="true" />
          <span>{s.label}</span>
        </button>
      ))}
      <style>{`
        .side-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 3px; border-radius: 12px; background: var(--panel-2); }
        .side-switch button {
          display: flex; align-items: center; justify-content: center; gap: 8px; height: 36px; min-width: 0; padding: 0 6px;
          font: inherit; font-size: 14px; font-weight: 400; color: var(--muted); background: transparent; border: 0;
          border-radius: 9px; cursor: pointer; white-space: nowrap; transition: background .18s ease, color .18s ease, box-shadow .18s ease;
        }
        .side-switch button:hover:not(.active) { color: var(--ink); }
        .side-switch button:focus-visible { outline: none; box-shadow: var(--focus-ring); }
        .side-switch button.active { background: var(--ace-navy); color: #fff; font-weight: 500; }
        .sidebar .side-switch button.active { background: #fff; color: #111; }
        .side-switch button svg { flex: none; }
        .side-switch.is-compact { display: none; }
        @media (max-width: 900px) {
          .topbar { flex-wrap: wrap; }
          .side-switch.is-compact { display: grid; order: 10; flex: 1 1 100%; min-width: 0; }
        }
        @media (prefers-reduced-motion: reduce) { .side-switch button { transition: none; } }
      `}</style>
    </div>
  );
}

// After an update goes live the page in an open tab is the old one: offer a reload.
function StaleBanner() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () => fetch("/admin/api/version")
      .then((r) => (r.ok ? r.json() : { stale: true }))
      .then((d) => { if (alive) setStale(!!d.stale); })
      .catch(() => {});
    check();
    const t = setInterval(check, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (!stale) return null;
  return (
    <div className="stale-banner" role="alert">
      A new version is live. <button type="button" className="link-btn" onClick={() => window.location.reload()}>Reload the page</button> to use it.
    </div>
  );
}

function Dashboard() {
  const page = usePathPage();
  // The sidebar side follows the page; a page on neither side (business, users, flags) keeps the last side.
  const [lastSide, setLastSide] = useState(readStoredSide);
  const side = sideOfPage(page) || lastSide;
  useEffect(() => { setLastSide(side); writeStoredSide(side); }, [side]);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [page]); // a new page closes the phone menu
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const meta = useLoad(() => api.get("/admin/api/meta"), []);
  // Who's signed in, their role and how many requests wait; reloaded when something changes.
  const [meTick, setMeTick] = useState(0);
  const meLoad = useLoad(() => api.get("/admin/api/auth/me"), [version, meTick]);
  useEffect(() => {
    const on = () => setMeTick((t) => t + 1);
    window.addEventListener("approvals-changed", on);
    return () => window.removeEventListener("approvals-changed", on);
  }, []);
  const [me, setMe] = useState(null);
  useEffect(() => {
    const d = meLoad.data;
    if (d && d.user) {
      if (d.user.role === "marketer") { window.location.reload(); return; } // their role changed: a different app
      setMe({ ...d.user, pages: d.pages, pending_requests: d.pending_requests, permissions: d.permissions, flags: d.flags, site: d.site || {} });
    }
  }, [meLoad.data]);
  const live = useLive(me);
  const biz = useLoad(() => api.get("/admin/api/business"), []);
  const [business, setBusiness] = useState(undefined);
  useEffect(() => { if (biz.data !== undefined) setBusiness(biz.data); }, [biz.data]);

  const quartersLoad = useLoad(
    () => (business ? api.get("/admin/api/quarters") : Promise.resolve(null)),
    [business?.stagger, business?.vat_reg_date, !!business, version],
  );
  const quarters = quartersLoad.data;
  // The picked quarter survives a page reload (per browser tab).
  const [quarterId, setQuarterIdState] = useState(() => {
    try { return sessionStorage.getItem("quarter"); } catch { return null; }
  });
  const setQuarterId = (id) => {
    setQuarterIdState(id);
    try { sessionStorage.setItem("quarter", id); } catch { /* storage unavailable */ }
  };
  const periodsLoad = useLoad(
    () => (business ? api.get("/admin/api/periods") : Promise.resolve(null)),
    [business?.stagger, business?.vat_reg_date, business?.year_end, !!business, version],
  );
  const periods = periodsLoad.data;
  // The picked period survives a page reload (per browser tab). A quarter period also picks the
  // VAT quarter; any longer period uses its latest VAT quarter for filing and the checklist.
  const [periodId, setPeriodIdState] = useState(() => {
    try { return sessionStorage.getItem("period"); } catch { return null; }
  });
  const setPeriodId = (id) => {
    setPeriodIdState(id);
    try { sessionStorage.setItem("period", id); } catch { /* storage unavailable */ }
    if (id.startsWith("q:")) setQuarterId(id.slice(2));
  };
  const period = useMemo(() => {
    if (!periods) return null;
    const all = Object.values(periods.options).flat();
    return all.find((o) => o.id === periodId) || all.find((o) => o.id === `q:${quarterId}`)
      || periods.options.quarter[0] || all[0];
  }, [periods, periodId, quarterId]);
  const quarter = useMemo(() => {
    if (!quarters) return null;
    if (period && period.kind === "quarter") return quarters.find((q) => `q:${q.id}` === period.id) || quarters[0];
    if (period) return quarters.find((q) => q.end <= period.end && q.end >= period.start) || quarters[0];
    return quarters.find((q) => q.id === quarterId) || quarters[0];
  }, [quarters, quarterId, period]);

  const error = meta.error || biz.error;
  if (error) {
    return (
      <div className="loading-screen">
        <div style={{ textAlign: "center" }}>
          <p>Can't reach the server: {error.message}</p>
          <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button>
        </div>
      </div>
    );
  }
  if (!meta.data || business === undefined || !me) {
    return <div className="loading-screen"><Loader2 className="spin" /></div>;
  }

  const ctx = { meta: meta.data, business, setBusiness, quarter, quarters, period, periods, setPeriodId,
    version, refresh, live, search, setSearch, me, site: me.site, isAdmin: me.role === "admin" };

  if (!business) {
    return (
      <AppCtx.Provider value={ctx}>
        <div className="onboard">
          <div className="onboard-hero">
            <div className="onboard-mark"><Car size={26} /></div>
            <div>
              <h1>Set up your business</h1>
              <p className="muted">Enter your company and VAT details once. You can change them later on the Business page.</p>
            </div>
          </div>
          <BusinessForm onSaved={(b) => { setBusiness(b); refresh(); }} />
        </div>
      </AppCtx.Provider>
    );
  }

  if (!quarter || !period) return <div className="loading-screen"><Loader2 className="spin" /></div>;
  const isAdmin = me.role === "admin";
  const carId = page.startsWith("car/") ? Number(page.slice(4)) : null;
  const soldCarId = page.startsWith("sold-car/") ? Number(page.slice(9)) : null; // display as sold: not in the stock book
  const expenseId = page.startsWith("expense/") ? Number(page.slice(8)) : null;
  // Old /admin/flag/<id> links: a flag lives on its expense's page now.
  const flagId = page.startsWith("flag/") ? Number(page.slice(5)) : null;
  const customerId = CUSTOMER.test(page) && me.site?.business === "ace" && allowed(me, "customers") ? page.slice(9) : null;
  // A user who opens an admin page (an old link, a typed address) lands on Home instead.
  const shown = carId || soldCarId || expenseId || flagId || customerId || (allowed(me, page) && !CUSTOMER.test(page)) ? page : DEFAULT_PAGE;
  const Current = carId || soldCarId || expenseId || flagId || customerId ? null : [...ACCOUNTS_PAGES, ...DEALER_PAGES, ...TOP_PAGES].find((p) => p.id === shown).Component;
  const navPage = carId || soldCarId ? "stock" : customerId ? "customers" : expenseId || flagId ? "expenses" : shown;
  const body = (
    <>
      <StaleBanner />
      <LivePopups live={live} />
      <main className="main">
        {carId ? <CarPage key={page} carId={carId} />
          : soldCarId ? <SoldCarPage key={page} soldId={soldCarId} />
          : customerId ? <CustomerPage key={page} customerId={customerId} />
          : expenseId ? <ExpensePage key={page} expenseId={expenseId} />
            : flagId ? <ExpensePage key={page} expenseId={flagId} /> : <Current key={shown} />}
      </main>
    </>
  );
  if (me.site?.business === "ace") {
    return (
      <AppCtx.Provider value={ctx}>
        <AceFrame page={page} active={navPage} side={side} business={business} quarter={quarter} period={period} periods={periods}
          setPeriodId={setPeriodId} version={version} me={me} search={search} setSearch={setSearch}>{body}</AceFrame>
      </AppCtx.Provider>
    );
  }
  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <Sidebar page={navPage} side={side}
          business={business} quarter={quarter} period={period}
          periods={periods} setPeriodId={setPeriodId} version={version} me={me}
          open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="content">
          <div className="topbar">
            <button type="button" className="icon-square menu-btn" aria-label="Open menu" aria-controls="main-menu"
              aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Menu size={18} />
            </button>
            <SideSwitch side={side} compact />
            <TopSearch value={search} onChange={setSearch} />
            <a href="/admin/flags" className={`icon-square top-link ${page === "flags" ? "active" : ""}`}
              aria-label={me.flags?.waiting ? `Flags, ${me.flags.waiting} waiting on you` : "Flags"}
              title={me.flags?.waiting ? `${me.flags.waiting} waiting on you` : `${me.flags?.open || 0} open flags`}
              aria-current={page === "flags" ? "page" : undefined} style={{ position: "relative" }}>
              <Flag size={18} />
              {(me.flags?.waiting > 0 || me.flags?.open > 0) && (
                <span className={`top-count ${me.flags.waiting > 0 ? "" : "top-count-quiet"}`}>
                  {me.flags.waiting > 0 ? me.flags.waiting : me.flags.open}
                </span>
              )}
            </a>
            <Reminders />
            <a href="/admin/users" className={`icon-square top-link ${page === "users" ? "active" : ""}`}
              aria-label={isAdmin ? "Users and your account" : "Your account"} title={isAdmin ? "Users and your account" : "Your account"}
              aria-current={page === "users" ? "page" : undefined}>
              <Users size={18} />
            </a>
            {isAdmin && (
              <>
                <a href="/admin/business" className={`icon-square top-link ${page === "business" ? "active" : ""}`}
                  aria-label="Business" title="Business" aria-current={page === "business" ? "page" : undefined}>
                  <Building2 size={18} />
                </a>
              </>
            )}
            {allowed(me, "website") && (
              <a href="/admin/website" className={`icon-square top-link ${me.site?.look === "skh" ? "" : "ace-top"} ${page === "website" ? "active" : ""}`}
                aria-label="Website" title="Website: settings and preview" aria-current={page === "website" ? "page" : undefined}>
                {me.site?.look === "skh" ? <Globe size={18} /> : <img src={aceMark} alt="" width={32} height={32} />}
              </a>
            )}
          </div>
          {body}
        </div>
      </div>
    </AppCtx.Provider>
  );
}


// The sign-in gate: nothing loads until the server says this browser is signed in. Any request
// that comes back "Please sign in" (an expired session) brings the sign-in page back.
export default function App() {
  const [state, setState] = useState({ loading: true });
  const [round, setRound] = useState(0);
  const check = useCallback(() => {
    fetch("/admin/api/auth/me").then((r) => r.json())
      .then((d) => { showBusiness(d.site?.business); return d; })
      .then((d) => setState({ signedIn: d.signed_in, notSetUp: d.required && !d.configured, title: d.site?.title, site: d.site, user: d.user }))
      .catch(() => setState((s) => ({ ...s, loading: false, signedIn: false, error: true })));
  }, []);
  useEffect(() => { if (state.title) document.title = state.title; }, [state.title]);
  useEffect(() => { if (!state.loading) wearBrand(state.site?.business); }, [state.loading, state.site?.business]);
  useEffect(() => {
    check();
    const out = () => setState((s) => ({ ...s, signedIn: false }));
    const other = () => window.location.reload(); // signed in to the other business in another tab
    window.addEventListener("auth-required", out);
    window.addEventListener("business-changed", other);
    return () => {
      window.removeEventListener("auth-required", out);
      window.removeEventListener("business-changed", other);
    };
  }, [check]);

  if (state.loading) return <div className="loading-screen"><Loader2 className="spin" /></div>;
  if (!state.signedIn) {
    return <LoginPage notSetUp={state.notSetUp} site={state.site}
      onSignedIn={(key) => { showBusiness(key); check(); setRound((n) => n + 1); setState((s) => ({ ...s, signedIn: true, user: null })); }} />;
  }
  if (!state.user) return <div className="loading-screen"><Loader2 className="spin" /></div>; // which app depends on the role
  if (state.user.role === "marketer") return <MarketerPage key={round} me={state.user} site={state.site || {}}><StaleBanner /></MarketerPage>;
  return <Dashboard key={round} />;
}
