import { useEffect, useRef, useState } from "react";
import { ArrowRight, Calculator, Car, FileText, LayoutGrid, PoundSterling, Phone, Truck, Users, Wrench, ShieldCheck } from "lucide-react";
import { Alert, Badge, Button, Empty, ListRow, Panel, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, plural, shortDate, todayIso } from "../../format.js";
import { navigate } from "../../router.js";
import AceDealerHome from "./AceDealerHome.jsx";

const go = (route) => { navigate(route); };

const KIT = [
  { label: "Stock Book", desc: "Every car, with costs and invoices.", icon: Car, tone: "blue", href: "/admin/stock" },
  { label: "Cars to Buy", desc: "Buy list and profit calculator.", icon: Calculator, tone: "blue", href: "/admin/buy" },
  { label: "Create Invoice", desc: "Sales, deposit, purchase, service, MOT.", icon: FileText, tone: "navy", href: "/admin/invoices" },
  { label: "Account", desc: "Expenses, bank, VAT return and reports.", icon: PoundSterling, tone: "navy", href: "/admin/home" },
  { label: "Customers", desc: "Cars, invoices and call backs.", icon: Users, tone: "green", href: "/admin/customers" },
  { label: "Deliveries", desc: "Deposit to handover, step by step.", icon: Truck, tone: "green", href: "/admin/deliveries" },
  { label: "Services and MOT", desc: "Bookings, MOTs and invoices.", icon: Wrench, tone: "amber", href: "/admin/aftersales" },
  { label: "Call backs", desc: "Who to ring, on the Customers page.", icon: ShieldCheck, tone: "amber", href: "/admin/customers" },
];

const AVATAR_TONES = ["#2F6FD0", "#15803D", "#B45309", "#7C3AED", "#14244F", "#BE185D"];

const block = (height, extra) => (
  <div style={{ height, borderRadius: 16, background: "var(--panel-2)", ...extra }} aria-hidden="true" />
);

// £124,600 -> £124.6k; small sums stay as money.
const compact = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) < 10000) return money(v);
  const k = v / 1000;
  return `${v < 0 ? "-" : ""}£${Math.abs(k).toFixed(1).replace(/\.0$/, "")}k`;
};

const initials = (name) => (name || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";

// "2026-12-03T10:30" -> "10:30" today, else "3 Dec, 10:30".
const callTime = (iso) => {
  if (!iso) return "";
  const t = iso.slice(11, 16);
  const day = iso.slice(0, 10);
  return day === todayIso() ? t : `${shortDate(day)}${t ? `, ${t}` : ""}`;
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

export default function DealerHomePage() {
  const { business, version, period, me, site } = useApp();
  const load = useLoad(() => api.get("/admin/api/dealer/summary", { p: period.id }), [version, period.id]);
  const d = load.data;

  const fromMe = me?.first_name && me.first_name !== "Owner" ? me.first_name : "";
  const name = (fromMe || (me?.owner ? (business?.owner_name || "").split(" ")[0] : "")).trim();
  const todayLong = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const sub = `${greeting()}${name ? `, ${name}` : ""} · ${todayLong}`;

  if (!d) {
    if (load.error) {
      return (
        <div className="stack dk-home">
          <Header sub={sub} />
          <Alert tone="error" title="Could not load the dealer home">{load.error.message}</Alert>
          <div><Button onClick={load.reload}>Try again</Button></div>
        </div>
      );
    }
    return (
      <div className="stack dk-home">
        <Header sub={sub} />
        <div className="dk-home-grid">
          <div className="dk-home-skel">{block(420)}</div>{block(200)}{block(200)}
        </div>
        <div className="dk-home-row3">{block(140)}{block(140)}{block(140)}</div>
      </div>
    );
  }

  const calls = d.calls || {};
  const mots = d.mots || {};
  const deliveries = d.deliveries || {};
  const buy = d.buy || {};
  const customers = d.customers || {};
  const invoices = d.recent_invoices || [];

  const callsOpen = calls.open || 0;
  const callsLate = calls.late || 0;
  const nextCalls = (calls.next || []).filter((c) => !(callsLate && c.name === calls.first_late && c.late)).slice(0, 2);
  const toHand = deliveries.open || 0;
  const deliveriesLate = deliveries.late || 0;
  const onTimePct = toHand ? Math.round(((toHand - deliveriesLate) / toHand) * 100) : 100;

  const recent = (
    <Panel title="Recent invoices" action="All invoices" onAction={() => go("/admin/invoices")}>
      {invoices.length ? (
        invoices.map((inv) => (
          <ListRow key={inv.id} icon={FileText}
            title={`${inv.invoice_no} · ${inv.reg}`}
            sub={`${inv.buyer_name} · ${shortDate(inv.invoice_date)}`}
            value={
              <span className={`dk-home-inv ${inv.void ? "is-void" : ""}`}>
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

  // Unsold cars whose MOT runs out within 30 days, or has run out.
  const stockMots = (mots.stock || []).length > 0 && (
    <Panel title="MOTs running out" action="All MOT reminders" onAction={() => go("/admin/aftersales")}>
      {mots.stock.slice(0, 6).map((m) => (
        <ListRow key={m.car_id} icon={ShieldCheck}
          title={`${m.reg || "No reg"} · ${m.make_model}`}
          sub={`${m.days < 0 ? "Ran out" : "Runs out"} ${shortDate(m.mot_expiry)}${m.job_id ? " · MOT job open" : ""}`}
          value={<Badge tone={m.days < 14 ? "red" : "orange"}>{m.days < 0 ? "Expired" : m.days === 0 ? "Last day" : `${plural(m.days, "day")} left`}</Badge>}
          onClick={() => go(m.job_id ? `/admin/jobs?job=${m.job_id}` : `/admin/car/${m.car_id}`)} />
      ))}
      {mots.stock.length > 6 && <p className="muted small">And {mots.stock.length - 6} more</p>}
    </Panel>
  );
  const motsDone = mots.on_jobs ? "All reminded or on a job" : "All reminded";

  if (site?.business === "ace") {
    return (
      <AceDealerHome sub={sub} error={load.error} trend={d.trend} kit={KIT} invoices={recent} mots={stockMots}
        tiles={[
          { label: "Deliveries to hand over", href: "/admin/deliveries", count: toHand, pct: onTimePct, tone: deliveriesLate ? "bad" : "good",
            text: deliveriesLate ? `${deliveriesLate} past ${deliveriesLate === 1 ? "its" : "their"} date` : "All on time" },
          { label: "MOTs due in 30 days", href: "/admin/aftersales", count: mots.due || 0,
            pct: mots.due ? Math.round(((mots.due - (mots.not_reminded || 0)) / mots.due) * 100) : 100, tone: mots.not_reminded ? "warn" : "good",
            text: mots.not_reminded ? `${mots.not_reminded} not reminded yet` : motsDone },
        ]}
        calls={{ open: callsOpen, late: callsLate, next: calls.next || [] }}
        customers={customers} buyCount={buy.count || 0} helpers={{ navigate, callTime, initials, compact }} />
    );
  }

  return (
    <div className="stack dk-home">
      <Header sub={sub} />

      {load.error && <Alert tone="error" title="Showing the last loaded figures">{load.error.message}</Alert>}

      <div className="dk-home-grid">
        {d.trend && <ProfitChart trend={d.trend} />}

        <section className="dk-home-cta" aria-label="Price up a car">
          <span className="dk-home-cta-icon"><Calculator size={20} /></span>
          <h3>Price up a car</h3>
          <p>Put in the price and see what you would make after prep, fees and VAT.</p>
          <button type="button" className="dk-home-go" onClick={() => go("/admin/buy")}>
            {plural(buy.count || 0, "car")} on your buy list <ArrowRight size={16} />
          </button>
        </section>

        <button type="button" className="dk-home-tile" onClick={() => go("/admin/customers")}>
          <span className="dk-home-label">
            <span>Call backs today</span>
            <span className={`dk-home-ol ${callsLate ? "is-red" : "is-green"}`}><Phone size={16} /></span>
          </span>
          <strong className="dk-home-big num">{callsOpen}</strong>
          <span className={`dk-home-sub ${callsLate ? "is-red" : "is-green"}`}>
            {callsLate ? `${callsLate} overdue${calls.first_late ? `: ${calls.first_late}` : ""}` : "None overdue"}
          </span>
          {nextCalls.length > 0 && (
            <span className="dk-home-next">
              {nextCalls.map((c, i) => (
                <span key={`${c.name}-${i}`}><span>{c.name}</span><span className="num">{callTime(c.due_at)}</span></span>
              ))}
            </span>
          )}
        </button>
      </div>

      <div className="dk-home-row3">
        <button type="button" className="dk-home-tile dk-home-side" onClick={() => go("/admin/deliveries")}>
          <span className="dk-home-ring"
            style={{ background: `conic-gradient(${deliveriesLate ? "var(--red)" : "#15803D"} ${onTimePct}%, var(--w-line, rgba(17, 17, 17, .08)) 0)` }}>
            <b className="num">{onTimePct}%</b>
          </span>
          <span className="dk-home-text">
            <span className="dk-home-label"><span>Deliveries</span></span>
            <strong className="dk-home-mid">{toHand} to hand over</strong>
            <span className={`dk-home-sub ${deliveriesLate ? "is-red" : "is-green"}`}>
              {deliveriesLate ? `${deliveriesLate} past ${deliveriesLate === 1 ? "its" : "their"} date` : "All on time"}
            </span>
          </span>
        </button>

        <button type="button" className="dk-home-tile dk-home-side" onClick={() => go("/admin/aftersales")}>
          <span className="dk-home-mot"><ShieldCheck size={26} /></span>
          <span className="dk-home-text">
            <span className="dk-home-label"><span>MOTs due in 30 days</span></span>
            <strong className="dk-home-big num">{mots.due || 0}</strong>
            <span className={`dk-home-sub ${mots.not_reminded ? "is-orange" : "is-green"}`}>
              {mots.not_reminded ? `${mots.not_reminded} not reminded yet` : motsDone}
            </span>
          </span>
        </button>

        <button type="button" className="dk-home-tile" onClick={() => go("/admin/customers")}>
          <span className="dk-home-label"><span>Customers</span></span>
          <span className="dk-home-cust">
            <span className="dk-home-text">
              <strong className="dk-home-big num">{customers.count || 0}</strong>
              <span className="dk-home-sub">{customers.new_this_month || 0} new this month</span>
            </span>
            {(customers.recent || []).length > 0 && (
              <span className="dk-home-avatars" aria-hidden="true">
                {customers.recent.slice(0, 4).map((n, i) => (
                  <span key={`${n}-${i}`} style={{ background: AVATAR_TONES[i % AVATAR_TONES.length] }}>{initials(n)}</span>
                ))}
              </span>
            )}
          </span>
        </button>
      </div>

      {stockMots}

      <div className="dk-home-kit-head">Dealer</div>
      <div className="dk-home-kit">
        {KIT.map((k) => (
          <button key={k.label} type="button" className={`dk-home-kit-card is-${k.tone}`} onClick={() => go(k.href)}>
            <span className="dk-home-kit-icon"><k.icon size={18} /></span>
            <span className="dk-home-kit-text">
              <strong>{k.label}</strong>
              <span>{k.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {recent}

      <style>{`
        .dk-home-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; min-width: 0; }
        .dk-home-head-l { display: flex; align-items: center; gap: 14px; min-width: 0; }
        .dk-home-head-l p { margin: 0 0 2px; }
        .dk-home-head-l h1 { margin: 0; }
        .dk-home-actions { display: flex; gap: 10px; flex-wrap: wrap; }
        .dk-home-btn {
          display: inline-flex; align-items: center; gap: 8px; font: inherit; font-weight: 500; font-size: 14px;
          border-radius: 10px; padding: 9px 14px; cursor: pointer; border: 1px solid var(--w-line, rgba(17, 17, 17, .14));
          background: var(--panel); color: var(--ink);
        }
        .dk-home-btn.is-dark { background: var(--brand-btn); color: var(--brand-btn-text); border-color: var(--brand-btn); }
        .dk-home-btn:hover { box-shadow: 0 0 0 1px var(--w-line, rgba(17, 17, 17, .12)); }
        .dk-home-chip {
          width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center;
          background: var(--ace-navy); color: #fff; flex: none;
        }
        .dk-home-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 16px; }
        .dk-home-grid > .dk-home-chart, .dk-home-skel { grid-row: span 2; }
        .dk-home-row3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        .dk-home-cta {
          position: relative; overflow: hidden; background: var(--ace-navy); color: #fff; border-radius: var(--radius, 16px);
          padding: 20px; display: flex; flex-direction: column; min-width: 0;
        }
        .dk-home-cta::after {
          content: ""; position: absolute; right: -50px; bottom: -70px; width: 200px; height: 200px;
          border-radius: 50%; background: rgba(255, 255, 255, .07); pointer-events: none;
        }
        .dk-home-cta::before {
          content: ""; position: absolute; right: 50px; bottom: -100px; width: 150px; height: 150px;
          border-radius: 50%; background: rgba(255, 255, 255, .05); pointer-events: none;
        }
        .dk-home-cta-icon {
          width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center;
          border: 1px solid rgba(255, 255, 255, .5); color: #fff;
        }
        .dk-home-cta h3 { font-size: 20px; font-weight: 500; margin: 14px 0 4px; color: #fff; }
        .dk-home-cta p { color: #BDBDBD; max-width: 30ch; font-size: 14px; margin: 0; }
        .dk-home-go {
          margin-top: auto; padding-top: 0; align-self: flex-start; position: relative; z-index: 1;
          display: inline-flex; align-items: center; gap: 8px; font: inherit; font-weight: 500;
          background: #fff; color: #111; border: 0; border-radius: 10px; padding: 9px 14px; cursor: pointer;
        }
        .dk-home-cta p + .dk-home-go { margin-top: 16px; }
        .dk-home-tile {
          display: flex; flex-direction: column; gap: 6px; text-align: left; font: inherit; color: var(--ink);
          background: var(--panel); border: 0; border-radius: var(--radius, 16px); padding: 18px 20px;
          cursor: pointer; min-width: 0;
        }
        .dk-home-tile:hover { box-shadow: 0 0 0 1px var(--w-line, rgba(17, 17, 17, .12)); }
        .dk-home-side { flex-direction: row; align-items: center; gap: 16px; }
        .dk-home-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
        .dk-home-label {
          display: flex; justify-content: space-between; align-items: center; gap: 8px;
          font-size: 13px; color: var(--muted); font-weight: 500;
        }
        .dk-home-ol {
          width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; flex: none;
          border: 1.5px solid currentColor;
        }
        .dk-home-ol.is-red { color: var(--red); }
        .dk-home-ol.is-green { color: var(--good, #15803D); }
        .dk-home-big { font-size: 34px; font-weight: 600; line-height: 1.1; }
        .dk-home-mid { font-size: 18px; font-weight: 600; line-height: 1.25; }
        .dk-home-sub { font-size: 13px; color: var(--muted); }
        .dk-home-sub.is-red { color: var(--red); font-weight: 600; }
        .dk-home-sub.is-green { color: var(--good, #15803D); font-weight: 600; }
        .dk-home-sub.is-orange { color: var(--warn, #B45309); font-weight: 600; }
        .dk-home-next {
          display: flex; flex-direction: column; gap: 6px; margin-top: 6px; padding-top: 10px;
          border-top: 1px solid var(--w-line, rgba(17, 17, 17, .08)); font-size: 14px;
        }
        .dk-home-next > span { display: flex; justify-content: space-between; gap: 10px; min-width: 0; }
        .dk-home-next > span > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .dk-home-next > span > span:last-child { color: var(--muted); flex: none; }
        .dk-home-ring {
          width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; flex: none; position: relative;
        }
        .dk-home-ring::before {
          content: ""; grid-area: 1 / 1; width: 56px; height: 56px; border-radius: 50%; background: var(--panel);
        }
        .dk-home-ring b { grid-area: 1 / 1; font-size: 15px; font-weight: 600; z-index: 1; }
        .dk-home-mot {
          width: 64px; height: 64px; border-radius: 18px; display: grid; place-items: center; color: var(--warn, #B45309);
          border: 2px solid #B45309; background: var(--warn-bg, #FDF5E8); flex: none;
        }
        .dk-home-cust { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
        .dk-home-avatars { display: flex; }
        .dk-home-avatars span {
          width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: #fff;
          font-size: 12px; font-weight: 600; border: 2px solid var(--panel); margin-left: -8px;
        }
        .dk-home-avatars span:first-child { margin-left: 0; }
        .dk-home-chart { background: var(--panel); border-radius: var(--radius, 16px); padding: 20px 22px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
        .dk-home-chart-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
        .dk-home-hero { display: block; font-size: clamp(30px, 5vw, 44px); font-weight: 600; line-height: 1.1; margin-top: 4px; }
        .dk-home-hero.is-loss, .dk-home-stats .is-loss { color: var(--red); }
        .dk-home-pill { font-size: 13px; font-weight: 600; padding: 5px 12px; border-radius: 999px; white-space: nowrap; }
        .dk-home-pill.is-up { background: var(--good-bg, #DDF2E4); color: var(--good, #14532D); }
        .dk-home-pill.is-down { background: var(--bad-bg, #FBE1DE); color: var(--bad, #A3221B); }
        .dk-home-plot { min-width: 0; overflow: hidden; flex: 1; display: flex; flex-direction: column; justify-content: flex-end; }
        .dk-home-plot svg { display: block; width: 100%; height: auto; }
        .dk-home-axis { display: flex; justify-content: space-between; margin-top: 4px; }
        .dk-home-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: dk-home-draw 1.1s ease-out forwards; }
        .dk-home-area, .dk-home-dot { opacity: 0; animation: dk-home-fade .5s ease-out .7s forwards; }
        @keyframes dk-home-draw { to { stroke-dashoffset: 0; } }
        @keyframes dk-home-fade { to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .dk-home-line { animation: none; stroke-dashoffset: 0; }
          .dk-home-area, .dk-home-dot { animation: none; opacity: 1; }
        }
        .dk-home-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding-top: 14px; border-top: 1px solid var(--w-line, rgba(17, 17, 17, .08)); }
        .dk-home-stats div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .dk-home-stats b { font-size: 20px; font-weight: 600; }
        .dk-home-stats span { font-size: 13px; color: var(--muted); }
        .dk-home-inv { display: inline-flex; gap: 8px; align-items: center; }
        .dk-home-inv.is-void { color: var(--muted); text-decoration: line-through; }
        .dk-home-kit-head { font-size: 16px; font-weight: 500; margin-top: 4px; }
        .dk-home-kit { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
        .dk-home-kit-card {
          display: flex; gap: 14px; align-items: flex-start; text-align: left; font: inherit; color: var(--ink);
          border: 0; border-radius: var(--radius, 16px); padding: 16px; cursor: pointer; min-width: 0;
        }
        .dk-home-kit-card:hover { box-shadow: 0 0 0 1px var(--w-line, rgba(17, 17, 17, .12)); }
        .dk-home-kit-card.is-blue { background: #EEF4FF; }
        .dk-home-kit-card.is-navy { background: var(--w-soft, #EEF0F8); }
        .dk-home-kit-card.is-green { background: var(--good-bg, #EDF7F0); }
        .dk-home-kit-card.is-amber { background: var(--warn-bg, #FDF5E8); }
        .dk-home-kit-icon {
          width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; color: #fff; flex: none;
        }
        .is-blue .dk-home-kit-icon { background: #2F6FD0; }
        .is-navy .dk-home-kit-icon { background: var(--ace-navy); }
        .is-green .dk-home-kit-icon { background: #15803D; }
        .is-amber .dk-home-kit-icon { background: #B45309; }
        .dk-home-kit-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .dk-home-kit-text strong { font-weight: 500; font-size: 15px; }
        .dk-home-kit-text span { font-size: 13px; color: var(--muted); }
        @media (max-width: 1100px) {
          .dk-home-kit { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .dk-home-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 900px) {
          .dk-home-grid, .dk-home-row3 { grid-template-columns: minmax(0, 1fr); }
          .dk-home-grid > .dk-home-chart, .dk-home-skel { grid-row: auto; }
        }
        @media (max-width: 560px) {
          .dk-home-kit { grid-template-columns: minmax(0, 1fr); }
          .dk-home-chip { width: 40px; height: 40px; border-radius: 12px; }
          .dk-home-chart { padding: 16px; }
          .dk-home-stats b { font-size: 17px; }
          .dk-home-tile { padding: 16px; }
          .dk-home-big { font-size: 28px; }
          .dk-home-actions { width: 100%; }
          .dk-home-btn { flex: 1 1 0; justify-content: center; }
        }
      `}</style>
    </div>
  );
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Counts a money figure up from 0 once it first shows (skipped when motion is reduced).
function useCountUp(target) {
  const [v, setV] = useState(reducedMotion() ? target : 0);
  useEffect(() => {
    if (reducedMotion()) { setV(target); return undefined; }
    let raf, t0;
    const step = (t) => {
      t0 ??= t;
      const k = Math.min(1, (t - t0) / 900);
      setV(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

// Profit over the last 30 days: a running total that draws in, with the total counting up.
function ProfitChart({ trend }) {
  const total = Number(trend.total) || 0;
  const prev = Number(trend.previous) || 0;
  const shown = useCountUp(total);
  const wrap = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!wrap.current || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  let run = 0;
  const pts = (trend.days || []).map((x) => (run += Number(x.profit) || 0));
  const H = 180, pad = 8;
  const hi = Math.max(0, ...pts), lo = Math.min(0, ...pts), span = hi - lo || 1;
  const y = (v) => pad + (H - pad * 2) * (1 - (v - lo) / span);
  const x = (i) => (i / Math.max(1, pts.length - 1)) * w;
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const colour = total < 0 ? "var(--red)" : "#15803D";
  const change = prev > 0 ? Math.round(((total - prev) / prev) * 100) : null;
  const first = trend.days?.[0]?.date;
  return (
    <section className="dk-home-chart" aria-label="Profit, last 30 days">
      <div className="dk-home-chart-top">
        <div>
          <span className="dk-home-label"><span>Profit, last 30 days</span></span>
          <strong className={`dk-home-hero num ${total < 0 ? "is-loss" : ""}`}>{money(shown)}</strong>
        </div>
        {change !== null && (
          <span className={`dk-home-pill ${change < 0 ? "is-down" : "is-up"}`}>
            {Math.abs(change)}% {change >= 0 ? "up" : "down"} on the 30 days before
          </span>
        )}
      </div>
      <div className="dk-home-plot" ref={wrap}>
        {pts.length > 0 && (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img"
            aria-label={`Profit over the last 30 days, ${money(total)} in total`}>
            <defs>
              <linearGradient id="dk-home-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={colour} stopOpacity=".18" /><stop offset="1" stopColor={colour} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={w} y1={H * g} y2={H * g} stroke="var(--w-line, rgba(17,17,17,.08))" strokeDasharray="3 5" />)}
            {lo < 0 && <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--w-line, rgba(17,17,17,.25))" />}
            <path d={`${line} L${w} ${H} L0 ${H} Z`} fill="url(#dk-home-area)" className="dk-home-area" />
            <path key={`${w}-${total}`} d={line} fill="none" stroke={colour} strokeWidth="3" strokeLinejoin="round"
              strokeLinecap="round" pathLength="1" className="dk-home-line" />
            <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1] || 0)} r="5" fill={colour} stroke="#fff" strokeWidth="2" className="dk-home-dot" />
          </svg>
        )}
        <div className="dk-home-axis muted small"><span>{first ? shortDate(first) : ""}</span><span>Today</span></div>
      </div>
      <div className="dk-home-stats">
        <div><b className="num">{trend.cars || 0}</b><span>{trend.cars === 1 ? "car sold" : "cars sold"}</span></div>
        <div><b className="num">{compact(trend.takings)}</b><span>sales</span></div>
        <div><b className="num">{trend.avg_days == null ? "None yet" : trend.avg_days}</b><span>days in stock on average</span></div>
        <div><b className={`num ${Number(trend.per_car) < 0 ? "is-loss" : ""}`}>{trend.per_car == null ? "None yet" : money(trend.per_car)}</b><span>profit per car</span></div>
      </div>
    </section>
  );
}

// Page header: greeting and date, the title, and the two main actions.
function Header({ sub }) {
  return (
    <div className="dk-home-head">
      <div className="dk-home-head-l">
        <span className="dk-home-chip" aria-hidden="true"><LayoutGrid size={22} /></span>
        <div>
          {sub && <p className="muted">{sub}</p>}
          <h1>Dealer</h1>
        </div>
      </div>
      <div className="dk-home-actions">
        <button type="button" className="dk-home-btn" onClick={() => go("/admin/invoices")}><FileText size={16} /> New invoice</button>
        <button type="button" className="dk-home-btn is-dark" onClick={() => go("/admin/buy")}><Calculator size={16} /> Price up a car</button>
      </div>
    </div>
  );
}
