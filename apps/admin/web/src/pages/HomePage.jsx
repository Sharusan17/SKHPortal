import {
  ArrowLeftRight, Banknote, Car, CheckCircle2, Circle, FileText, FileWarning, Gavel,
  Flag, Globe, Package, PoundSterling, Receipt, TrendingUp, Upload, Wrench,
} from "lucide-react";
import {
  Alert, Badge, Button, Empty, InkCard, ListRow, PageHeader, Panel, Progress, StatCard, useLoad,
} from "../components/ui.jsx";
import { useApp } from "../context.js";
import { api } from "../api.js";
import { longDate, money, plural, shortDate, ukDate } from "../format.js";
import { navigate } from "../router.js";
import AceHomePage from "./AceHomePage.jsx";

const STAGES = [
  { key: "bought", label: "Bought" },
  { key: "in_prep", label: "In prep" },
  { key: "for_sale", label: "For sale" },
  { key: "sold", label: "Sold this quarter" },
];

const ACTION_ICON = { bill: Receipt, prep: Wrench, document: FileWarning, payment: Banknote, bank: ArrowLeftRight };

const QUICK = [
  { label: "Import bank statement", icon: Upload, href: "/admin/bank" },
  { label: "Create Invoice", icon: FileText, href: "/admin/invoices" },
  { label: "Add a car", icon: Car, variant: "primary", href: "/admin/stock" },
];

const go = (route) => { navigate(route); };

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function actionRoute(a) {
  if (a.kind === "payment") return "/admin/invoices";
  if (a.kind === "bank") return "/admin/bank";
  return a.car_id ? `/admin/car/${a.car_id}` : "/admin/stock";
}

const block = (height) => (
  <div style={{ height, borderRadius: 16, background: "var(--panel-2)" }} aria-hidden="true" />
);

const stageChip = {
  display: "flex", flexDirection: "column", gap: 2, padding: "10px 12px", borderRadius: 12,
  background: "var(--panel)", border: "1px solid var(--border)", color: "var(--ink)", textDecoration: "none", minWidth: 0,
};

const quickLink = {
  display: "flex", alignItems: "center", gap: 12, textDecoration: "none", color: "var(--ink)",
  fontWeight: 500, padding: 16,
};

const allClear = {
  display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10,
  background: "var(--green-bg)", color: "var(--green)", fontSize: 14, fontWeight: 500,
};

// The period's result after running costs. Car profit already takes off costs linked to a car.
function ProfitAndLoss({ pnl, href }) {
  const Net = href ? "a" : "div";
  const net = Number(pnl.net_profit) || 0;
  const rows = [
    ["Sales (before VAT)", pnl.sales_ex_vat, `${plural(pnl.cars_sold, "car")} · ${money(pnl.takings)} taken`],
    ["Profit on cars", pnl.car_profit, "After purchase, fees, prep and VAT"],
    ["Running costs", -Number(pnl.running_costs), "Not linked to a car, before VAT"],
    ["Other income", pnl.other_income, "With delivery and accessories, before VAT"],
  ];
  return (
    <Panel title={`Profit and loss · ${pnl.label}`}>
      <div className="pnl">
        {rows.map(([label, value, sub]) => (
          <div key={label} className="pnl-cell">
            <span className="small muted">{label}</span>
            <strong className={`num ${label === "Profit on cars" && Number(value) > 0 ? "is-good" : Number(value) < 0 ? "is-bad" : ""}`}>{money(value)}</strong>
            <span className="small muted">{sub}</span>
          </div>
        ))}
        <Net href={href} className={`pnl-cell pnl-net ${net < 0 ? "is-loss" : ""}`}>
          <span className="small">{net < 0 ? "Net loss" : "Net profit"}</span>
          <strong className="num">{money(net)}</strong>
          <span className="small">Before tax and wages</span>
        </Net>
      </div>
    </Panel>
  );
}

export default function HomePage() {
  const { business, version, period, me, site } = useApp();
  const home = useLoad(() => api.get("/admin/api/home", { p: period.id }), [version, period.id]);
  const d = home.data;

  if (!d) {
    if (home.error) {
      return (
        <div className="stack">
          <PageHeader title="Home" />
          <Alert tone="error" title="Could not load the dashboard">{home.error.message}</Alert>
          <div><Button onClick={home.reload}>Try again</Button></div>
        </div>
      );
    }
    return (
      <div className="stack">
        <PageHeader title="Home" />
        {block(120)}
        <div className="grid-3">{block(120)}{block(120)}{block(120)}</div>
        {block(200)}
      </div>
    );
  }

  const quarter = d.quarter || {};
  const stock = d.stock || {};
  const stage = stock.by_stage || {};
  const sold = d.sold || {};
  const actions = d.actions || [];
  const progress = d.progress || {};
  const total = progress.total || 0;
  const categorised = progress.categorised || 0;
  const receiptsNeeded = progress.receipts_needed || 0;
  const receiptsAttached = progress.receipts_attached || 0;
  const warnings = progress.warnings || 0;
  const next = d.next_to_file;
  // The person signed in, by first name (the owner's comes from the owner name). Never the company name.
  const fromMe = me?.first_name && me.first_name !== "Owner" ? me.first_name : "";
  const name = (fromMe || (me?.owner ? (business?.owner_name || "").split(" ")[0] : "")).trim();
  const todayLong = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  // The next return to send: the latest ended quarter if it isn't filed yet, else this quarter's.
  const submit = next
    ? { date: next.deadline, label: next.quarter, overdue: next.overdue }
    : { date: quarter.deadline, label: quarter.label, overdue: false };
  const daysLeft = submit.date ? Math.round((new Date(submit.date) - new Date(new Date().toDateString())) / 86400000) : null;
  // Named by quarter: the return due next is often not the quarter the amount above is for.
  const submitText = !submit.date ? "Nothing due"
    : submit.overdue ? `${submit.label} return overdue · was due ${longDate(submit.date)}`
    : `${submit.label} return due ${longDate(submit.date)}`;
  const submitLeft = !submit.date || submit.overdue ? "" : daysLeft === 0 ? "Today" : `${plural(daysLeft, "day")} left`;

  const hello = `${greeting()}${name ? `, ${name}` : ""}`;
  const flagged = d.flagged_expenses > 0 && (
    <a href="/admin/expenses?filter=flagged" className="flag-banner">
      <Flag size={16} />
      <span>{`${plural(d.flagged_expenses, "expense")} flagged to look at`}</span>
      <span className="flag-banner-go">Review</span>
    </a>
  );
  const recent = (
    <Panel title="Recent invoices" action="All invoices" onAction={() => go("/admin/invoices")}>
      {(d.recent_invoices || []).length ? (
        d.recent_invoices.map((inv) => (
          <ListRow key={inv.id} icon={FileText}
            title={`${inv.invoice_no} · ${inv.reg}`}
            sub={`${inv.buyer_name} · ${shortDate(inv.invoice_date)}`}
            value={
              <span style={{ display: "inline-flex", gap: 8, alignItems: "center", color: inv.void ? "var(--muted)" : undefined, textDecoration: inv.void ? "line-through" : "none" }}>
                {inv.void && <Badge tone="red">Void</Badge>}
                {money(inv.total)}
              </span>
            }
            onClick={() => go("/admin/invoices")} />
        ))
      ) : (
        <Empty title="No invoices yet" />
      )}
    </Panel>
  );
  const stages = STAGES.map((s) => ({ ...s, count: s.key === "sold" ? sold.count || 0 : stage[s.key] || 0 }));

  if (site?.business === "ace") {
    return (
      <AceHomePage hello={hello} today={todayLong} quick={QUICK} website={me?.site?.website_home} error={home.error}
        quarter={quarter} stock={stock} sold={sold} stages={stages} vatSoFar={d.vat_so_far}
        submit={submit} submitText={submitText} submitLeft={submitLeft}
        actions={actions} actionIcon={ACTION_ICON} actionRoute={actionRoute}
        progress={{ categorised, total, receiptsAttached, receiptsNeeded, warnings }}
        parts={{ flagged, recent, pnl: d.pnl && <ProfitAndLoss pnl={d.pnl} href="/admin/reports" /> }} go={go} />
    );
  }

  return (
    <>
      <div className="stack">
        <div className="page-head">
          <div>
            <h1>{hello}</h1>
            <p className="muted">{todayLong}</p>
          </div>
          <div className="page-actions">
            {me?.site?.website_home && (
              <a className="btn btn-secondary" href={me.site.website_home} target="_blank" rel="noopener noreferrer">
                <Globe size={16} />View website
              </a>
            )}
            {QUICK.map((q) => (
              <Button key={q.label} icon={q.icon} variant={q.variant} onClick={() => go(q.href)}>{q.label}</Button>
            ))}
          </div>
        </div>

        {home.error && <Alert tone="error" title="Showing the last loaded figures">{home.error.message}</Alert>}

        {flagged}

        {/* Summary row, all the same height. The dark one is what's owed to HMRC and when. */}
        <div className="hp-top">
          <a href="/admin/return" className="hp-ink" aria-label="Open the VAT return">
            <InkCard title={`VAT so far · ${quarter.label || ""}`} chip="HMRC" amount={money(d.vat_so_far)}
              footLeft={submitText}
              footRight={submitLeft} />
          </a>
          <StatCard tone="plain" icon={Package} label="In stock · incl. VAT"
            sub={`${plural(stock.count || 0, "car")} · what you paid, VAT included`}
            value={money(stock.paid ?? stock.at_cost)} onClick={() => go("/admin/stock")} />
          <StatCard tone="plain" icon={TrendingUp} label={`Sold · ${sold.label || "this quarter"} · incl. VAT`}
            sub={`${plural(sold.count || 0, "car")} · profit ${money(sold.profit || 0)} after VAT`}
            value={money(sold.takings || 0)} onClick={() => go("/admin/stock")} />
          {d.pnl && (
            <StatCard tone="plain" icon={PoundSterling} label={Number(d.pnl.net_profit) < 0 ? "Net loss" : "Net profit"}
              sub={`${d.pnl.label} · before tax and wages`} value={money(d.pnl.net_profit)} onClick={() => go("/admin/reports")} />
          )}
        </div>

        <div className="hp-cols hp-first">
          <Panel title="Needs action">
            {actions.length ? (
              actions.map((a, i) => (
                <ListRow key={`${a.kind}-${a.car_id || a.invoice_id || i}`}
                  icon={ACTION_ICON[a.kind] || Circle} title={a.text}
                  onClick={() => go(actionRoute(a))} />
              ))
            ) : (
              <div style={allClear}><CheckCircle2 size={18} /> All caught up</div>
            )}
          </Panel>
          {recent}
        </div>

        {d.pnl && <ProfitAndLoss pnl={d.pnl} />}

        <Panel title="Stock by stage" action="Stock Book" onAction={() => go("/admin/stock")}>
          <div className="hp-stages">
            {stages.map((s) => (
              <a key={s.key} href="/admin/stock" style={stageChip}>
                <span className="small muted">{s.label}</span>
                <span style={{ fontSize: 22, fontWeight: 600 }}>{s.count}</span>
              </a>
            ))}
          </div>
        </Panel>

        <div className="hp-cols">
          <Panel title="To categorise" action="View all" onAction={() => go("/admin/bank")}>
            {(d.to_categorise || []).length ? (
              d.to_categorise.map((t) => (
                <ListRow key={t.id} title={t.description} sub={ukDate(t.date)}
                  onClick={() => go("/admin/bank")}
                  value={<span style={{ color: t.amount > 0 ? "var(--green)" : undefined }}>{money(t.amount)}</span>} />
              ))
            ) : (
              <Empty title="Nothing to categorise" />
            )}
          </Panel>
          <Panel title="Quarter checklist">
            <Progress label={`Bank lines categorised ${categorised} of ${total}`}
              value={total ? categorised / total : 0} />
            <div className="stack-sm" style={{ marginTop: 8 }}>
              <ListRow icon={receiptsAttached >= receiptsNeeded ? CheckCircle2 : Circle}
                title="Receipts attached" value={`${receiptsAttached}/${receiptsNeeded}`} />
              <ListRow icon={warnings === 0 ? CheckCircle2 : Circle}
                title="Checks open" value={String(warnings)} />
            </div>
          </Panel>
        </div>
      </div>

      <style>{`
        .hp-top { display: grid; grid-template-columns: 1.35fr repeat(3, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
        .hp-top > * { height: 100%; }
        .hp-ink { display: block; text-decoration: none; color: inherit; }
        .hp-ink > * { height: 100%; box-sizing: border-box; }
        .hp-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; }
        .hp-first { grid-template-columns: 1.25fr minmax(0, 1fr); align-items: stretch; }
        .hp-stages { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        @media (max-width: 1100px) { .hp-top { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 800px) {
          .hp-top, .hp-cols, .hp-first { grid-template-columns: minmax(0, 1fr); }
          .hp-stages { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
      `}</style>
    </>
  );
}
