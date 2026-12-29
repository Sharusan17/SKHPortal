import { ArrowRight, CalendarClock, CheckCircle2, Circle, Globe, Package, TrendingUp } from "lucide-react";
import { Alert, Button, InkCard, ListRow, Panel, StatCard } from "../components/ui.jsx";
import { longDate, money, plural } from "../format.js";

// ACE's Account home. HomePage loads and works out everything; this only lays it out.
//   parts: { flagged, recent, pnl } are the same blocks the other business's page shows
export default function AceHomePage({ hello, today, quick, website, error, quarter, stock, sold, stages, vatSoFar, submit, submitText, submitLeft,
  actions, actionIcon, actionRoute, progress, parts, go }) {
  const { categorised, total, receiptsAttached, receiptsNeeded, warnings } = progress;
  const most = Math.max(1, ...stages.map((s) => s.count));
  const checks = [
    ["Bank lines categorised", `${categorised} of ${total}`, categorised >= total],
    ["Receipts attached", `${receiptsAttached}/${receiptsNeeded}`, receiptsAttached >= receiptsNeeded],
    ["Checks open", String(warnings), warnings === 0],
  ];
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{hello}</h1>
          <p className="muted">{today}</p>
        </div>
        <div className="page-actions ah-quick">
          {website && (
            <a className="btn btn-secondary" href={website} target="_blank" rel="noopener noreferrer"><Globe size={16} />View website</a>
          )}
          {quick.map((q) => <Button key={q.label} icon={q.icon} onClick={() => go(q.href)}>{q.label}</Button>)}
        </div>
      </div>

      {error && <Alert tone="error" title="Showing the last loaded figures">{error.message}</Alert>}
      {parts.flagged}

      <div className="ah-boxes">
        <StatCard tone="sage" icon={Package} label="In stock · incl. VAT" sub={`${plural(stock.count || 0, "car")} · what you paid, VAT included`}
          value={money(stock.paid ?? stock.at_cost)} onClick={() => go("/admin/stock")} />
        <StatCard tone="blush" icon={TrendingUp} label={`Sold · ${sold.label || "this quarter"} · incl. VAT`}
          sub={`${plural(sold.count || 0, "car")} · profit ${money(sold.profit || 0)} after VAT`}
          value={money(sold.takings || 0)} onClick={() => go("/admin/stock")} />
        <a href="/admin/return" aria-label="Open the VAT return">
          <InkCard title={quarter.label || "VAT"} chip="HMRC" amount={money(vatSoFar)} footLeft="VAT so far"
            footRight={quarter.deadline ? `Due ${longDate(quarter.deadline)}` : ""} />
        </a>
        <a href="/admin/return" aria-label="Open the VAT return">
          <StatCard tone="lilac" icon={CalendarClock} label={submit.overdue ? "Return overdue" : "Next submission date"}
            sub={submit.date ? [submit.label, submitLeft].filter(Boolean).join(" · ") : submitText}
            value={submit.date ? <span className="ah-date">{longDate(submit.date)}</span> : "None"} />
        </a>
      </div>

      {parts.pnl}

      <div className="ah-cols">
        <div className="ah-col">
          <Panel title="Needs action">
            {actions.length ? actions.map((a, i) => (
              <ListRow key={`${a.kind}-${a.car_id || a.invoice_id || i}`} icon={actionIcon[a.kind] || Circle} title={a.text}
                value={<ArrowRight size={16} className="muted" aria-hidden="true" />} onClick={() => go(actionRoute(a))} />
            )) : <div className="ah-check is-ok"><CheckCircle2 size={18} /> All caught up</div>}
          </Panel>
          <Panel title="Stock by stage" action="Stock Book" onAction={() => go("/admin/stock")}>
            {stages.map((s) => (
              <a key={s.key} href="/admin/stock" className="ah-bar">
                <span>{s.label}</span>
                <i className={s.count ? "" : "is-none"} style={{ width: `${(s.count / most) * 100}%` }} />
                <b className="num">{s.count}</b>
              </a>
            ))}
          </Panel>
        </div>
        <div className="ah-col">
          <Panel title="Quarter checklist">
            {checks.map(([label, value, ok]) => (
              <div key={label} className={`ah-check ${ok ? "is-ok" : ""}`}>
                {ok ? <CheckCircle2 size={18} aria-label="Done" /> : <Circle size={18} aria-label="To do" />}
                <span>{label}</span><b className="num">{value}</b>
              </div>
            ))}
            <div className="ah-pg" role="progressbar" aria-label="Bank lines categorised" aria-valuemin={0} aria-valuemax={total} aria-valuenow={categorised}>
              <i style={{ width: `${total ? (categorised / total) * 100 : 0}%` }} />
            </div>
          </Panel>
          {parts.recent}
        </div>
      </div>
    </div>
  );
}
