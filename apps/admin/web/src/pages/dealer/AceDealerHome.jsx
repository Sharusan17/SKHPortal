import { ArrowRight, Calculator, FileText } from "lucide-react";
import { Alert, Button, Panel } from "../../components/ui.jsx";
import { money, plural, shortDate } from "../../format.js";

// ACE's Dealer home: the last 30 days' profit over the car, then what needs doing. DealerHomePage
// loads the figures and passes them in.
export default function AceDealerHome({ sub, error, trend, tiles, calls, customers, buyCount, kit, invoices, mots, helpers }) {
  const { navigate, callTime, initials, compact } = helpers;
  return (
    <div className="stack">
      <Hero sub={sub} trend={trend} navigate={navigate} compact={compact} />
      {error && <Alert tone="error" title="Showing the last loaded figures">{error.message}</Alert>}

      <div className="ad-row">
        {tiles.map((t) => (
          <a key={t.label} href={t.href} className="ad-tile ad-gauge">
            <Gauge pct={t.pct} tone={t.tone} />
            <strong className="num">{t.count}</strong>
            <b>{t.label}</b>
            <span className={t.tone}>{t.text}</span>
          </a>
        ))}
        <a href="/admin/customers" className="ad-tile">
          <span className="ad-top"><b>Customers</b><strong className="num">{customers.count || 0}</strong></span>
          <span className="muted">{customers.new_this_month || 0} new this month</span>
          {(customers.recent || []).length > 0 && (
            <span className="ad-av" aria-hidden="true">
              {customers.recent.slice(0, 4).map((n, i) => <span key={`${n}-${i}`}>{initials(n)}</span>)}
            </span>
          )}
        </a>
        <section className="ad-tile ad-price" aria-label="Price up a car">
          <h3>Price up a car</h3>
          <p>Put in the price and see what you would make after prep, fees and VAT.</p>
          <a href="/admin/buy" className="btn btn-primary">{plural(buyCount, "car")} on your buy list <ArrowRight size={16} /></a>
        </section>
      </div>

      {mots}

      <div className="ah-cols">
        {invoices}
        <Panel title="Call backs today" className="ad-calls">
          <span className="ad-count num" aria-label={plural(calls.open || 0, "call back")}>{calls.open || 0}</span>
          {calls.next.map((c, i) => (
            <a key={`${c.name}-${i}`} href="/admin/customers" className="ad-call">
              <span>{c.name}</span>{c.late && <em>Overdue</em>}<span className="num">{callTime(c.due_at)}</span>
            </a>
          ))}
          {!calls.open && <p className="muted ad-call">Nobody to ring</p>}
          <div className="ad-foot">{calls.late > 0 && <em>{calls.late} overdue</em>}<Button size="sm" onClick={() => navigate("/admin/customers")}>All call backs</Button></div>
        </Panel>
      </div>

      <h2 className="ad-kit-head">Dealer</h2>
      <div className="ad-kit">
        {kit.map((k) => (
          <a key={k.label} href={k.href}><k.icon size={20} aria-hidden="true" /><span><b>{k.label}</b><span>{k.desc}</span></span></a>
        ))}
      </div>
    </div>
  );
}

function Hero({ sub, trend, navigate, compact }) {
  const total = Number(trend?.total) || 0;
  const prev = Number(trend?.previous) || 0;
  const change = prev > 0 ? Math.round(((total - prev) / prev) * 100) : null;
  const perCar = trend?.per_car;
  return (
    <section className="ace-hero" aria-label="Profit, last 30 days">
      <div className="ace-hero-in">
        <p>{sub}</p>
        <h1 className={total < 0 ? "is-loss" : ""}>{!trend ? "Dealer" : `${money(Math.abs(total))} ${total < 0 ? "loss" : "profit"}`}</h1>
        {trend && (
          <p className={`up ${change < 0 ? "is-down" : ""}`}>
            Last 30 days{change === null ? "" : `, ${Math.abs(change)}% ${change >= 0 ? "up" : "down"} on the 30 days before`}
          </p>
        )}
        <div className="ace-hero-acts">
          <Button icon={FileText} onClick={() => navigate("/admin/invoices")}>New invoice</Button>
          <Button variant="primary" icon={Calculator} onClick={() => navigate("/admin/buy")}>Price up a car</Button>
        </div>
      </div>
      <div className="ace-hero-plot">{trend && <Line days={trend.days || []} total={total} />}</div>
      {trend && (
        <dl className="ace-hero-stats">
          <div><dt>{trend.cars === 1 ? "car sold" : "cars sold"}</dt><dd>{trend.cars || 0}</dd></div>
          <div><dt>sales</dt><dd>{compact(trend.takings)}</dd></div>
          <div><dt>days in stock on average</dt><dd>{trend.avg_days == null ? "None yet" : trend.avg_days}</dd></div>
          <div><dt>profit per car</dt><dd className={Number(perCar) < 0 ? "is-loss" : ""}>{perCar == null ? "None yet" : money(perCar)}</dd></div>
        </dl>
      )}
    </section>
  );
}

// The running total over the 30 days, stretched to the banner's width.
function Line({ days, total }) {
  let run = 0;
  const pts = days.map((x) => (run += Number(x.profit) || 0));
  if (!pts.length) return null;
  const hi = Math.max(0, ...pts), lo = Math.min(0, ...pts), span = hi - lo || 1;
  const at = pts.map((v, i) => `${((i / Math.max(1, pts.length - 1)) * 1000).toFixed(1)} ${(8 + 114 * (1 - (v - lo) / span)).toFixed(1)}`).join(" L");
  const colour = total < 0 ? "#FF6B6B" : "#2CD4E6";
  return (
    <svg viewBox="0 0 1000 130" preserveAspectRatio="none" role="img"
      aria-label={`Profit from ${shortDate(days[0].date)} to today, ${money(total)} in total`}>
      <path d={`M${at} L1000 130 L0 130 Z`} fill={colour} opacity=".18" />
      <path d={`M${at}`} fill="none" stroke={colour} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// A half circle, filled to pct.
function Gauge({ pct, tone }) {
  const d = "M10 70 A50 50 0 0 1 110 70";
  return (
    <svg viewBox="0 0 120 78" aria-hidden="true">
      <path d={d} stroke="var(--track)" />
      {pct > 0 && <path d={d} stroke={`var(--${tone})`} pathLength="100" strokeDasharray={`${pct} 200`} />}
    </svg>
  );
}
