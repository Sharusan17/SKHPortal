import { ArrowRight, Calculator, Car, FileText, HandCoins, LayoutGrid, PoundSterling, Package, Phone, Truck, Users, Wrench, ShieldCheck, TrendingUp } from "lucide-react";
import { Alert, Badge, Button, Empty, ListRow, Panel, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, plural, shortDate } from "../../format.js";
import { navigate } from "../../router.js";

const go = (route) => { navigate(route); };

const KIT = [
  { label: "Stock Book", desc: "Every car, with costs and invoices.", icon: Car, tone: "blue", href: "/admin/stock" },
  { label: "Cars to Buy", desc: "Buy list and profit calculator.", icon: Calculator, tone: "blue", href: "/admin/buy" },
  { label: "Create Invoice", desc: "Sales, deposit, purchase, service, MOT.", icon: FileText, tone: "navy", href: "/admin/invoices" },
  { label: "Accounts", desc: "Expenses, bank, VAT return and reports.", icon: PoundSterling, tone: "navy", href: "/admin/home" },
  { label: "Customers", desc: "Cars, invoices, calls and MOTs.", icon: Users, tone: "green", href: "/admin/customers" },
  { label: "Deliveries", desc: "Deposit to handover, step by step.", icon: Truck, tone: "green", href: "/admin/deliveries" },
  { label: "Services and MOT", desc: "Workshop bookings by day.", icon: Wrench, tone: "amber", href: "/admin/aftersales" },
  { label: "Call backs and MOT", desc: "Who is due, and who to ring.", icon: ShieldCheck, tone: "amber", href: "/admin/aftersales" },
  { label: "Investments", desc: "Who put in what, car by car.", icon: HandCoins, tone: "navy", href: "/admin/invest", admin: true },
];

const block = (height) => (
  <div style={{ height, borderRadius: 16, background: "var(--panel-2)" }} aria-hidden="true" />
);

export default function DealerHomePage() {
  const { version, period, isAdmin } = useApp();
  const load = useLoad(() => api.get("/admin/api/dealer/summary", { p: period.id }), [version, period.id]);
  // Investments are for admins only; users never ask for them.
  const inv = useLoad(() => (isAdmin ? api.get("/admin/api/investments/summary") : Promise.resolve(null)), [version, isAdmin]);
  const d = load.data;

  if (!d) {
    if (load.error) {
      return (
        <div className="stack dk-home">
          <Header />
          <Alert tone="error" title="Could not load the dealer home">{load.error.message}</Alert>
          <div><Button onClick={load.reload}>Try again</Button></div>
        </div>
      );
    }
    return (
      <div className="stack dk-home">
        <Header />
        {block(140)}
        <div className="dk-home-bento">{block(150)}{block(150)}{block(150)}{block(150)}{block(150)}{block(150)}</div>
        {block(200)}
      </div>
    );
  }

  const stock = d.stock || {};
  const sold = d.sold || {};
  const calls = d.calls || {};
  const mots = d.mots || {};
  const deliveries = d.deliveries || {};
  const buy = d.buy || {};
  const invoices = d.recent_invoices || [];

  const callsOpen = calls.open || 0;
  const callsLate = calls.late || 0;
  const toHand = deliveries.open || 0;
  const deliveriesLate = deliveries.late || 0;
  const onTimePct = toHand ? Math.round(((toHand - deliveriesLate) / toHand) * 100) : 100;
  const profit = Number(sold.profit) || 0;
  const profitTone = profit < 0 ? "is-loss" : "is-profit";
  const todayLong = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="stack dk-home">
      <Header sub={todayLong} />

      {load.error && <Alert tone="error" title="Showing the last loaded figures">{load.error.message}</Alert>}

      <div className="dk-home-bento">
        <section className="dk-home-cta" aria-label="Price up a car">
          <span className="dk-home-cta-icon"><Calculator size={20} /></span>
          <h3>Price up a car</h3>
          <p>Put in the price and see what you would make after prep, fees and VAT.</p>
          <button type="button" className="dk-home-go" onClick={() => go("/admin/buy")}>
            {plural(buy.count || 0, "car")} on your buy list <ArrowRight size={16} />
          </button>
        </section>

        <button type="button" className="dk-home-tile" onClick={() => go("/admin/aftersales")}>
          <span className="dk-home-label">
            <span>Call backs today</span>
            <span className={`dk-home-icon ${callsLate ? "is-red" : "is-green"}`}><Phone size={15} /></span>
          </span>
          <strong className="dk-home-big num">{callsOpen}</strong>
          <span className={`dk-home-sub ${callsLate ? "is-red" : "is-green"}`}>
            {callsLate ? `${callsLate} overdue` : "None overdue"}
          </span>
        </button>

        <button type="button" className="dk-home-tile dk-home-row" onClick={() => go("/admin/deliveries")}>
          <span
            className="dk-home-ring"
            style={{ background: `conic-gradient(${deliveriesLate ? "var(--red)" : "var(--green)"} ${onTimePct}%, rgba(17, 17, 17, .08) 0)` }}
          >
            <b className="num">{toHand}</b>
          </span>
          <span className="dk-home-text">
            <span className="dk-home-label"><span>Deliveries</span></span>
            <strong className="dk-home-mid num">{plural(toHand, "car")} to hand over</strong>
            <span className={`dk-home-sub ${deliveriesLate ? "is-red" : "is-green"}`}>
              {deliveriesLate ? `${deliveriesLate} past its date` : "All on time"}
            </span>
          </span>
        </button>

        <button type="button" className="dk-home-tile dk-home-row" onClick={() => go("/admin/aftersales")}>
          <span className="dk-home-mot"><ShieldCheck size={24} /></span>
          <span className="dk-home-text">
            <span className="dk-home-label"><span>MOTs due</span></span>
            <strong className="dk-home-mid num">{mots.due || 0}</strong>
            <span className="dk-home-sub is-orange">{mots.not_reminded || 0} not reminded yet</span>
          </span>
        </button>

        <button type="button" className="dk-home-tile" onClick={() => go("/admin/stock")}>
          <span className="dk-home-label"><span>In stock</span><span className="dk-home-icon is-blue"><Package size={15} /></span></span>
          <strong className="dk-home-big num">{stock.count || 0}</strong>
          <span className="dk-home-sub">{money(stock.paid || 0)} paid for them, VAT included</span>
        </button>

        <button type="button" className="dk-home-tile" onClick={() => go("/admin/stock")}>
          <span className="dk-home-label"><span>Sold · {sold.label || "this period"}</span><span className="dk-home-icon is-blue"><TrendingUp size={15} /></span></span>
          <strong className="dk-home-big num">{plural(sold.count || 0, "car")}</strong>
          <span className="dk-home-sub">
            {money(sold.takings || 0)} taken · <span className={`dk-home-figure ${profitTone}`}>{money(profit)} profit</span>
          </span>
        </button>
      </div>

      {isAdmin && inv.data && <InvestTile s={inv.data} />}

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

      <div className="dk-home-kit-head">Dealer kit</div>
      <div className="dk-home-kit">
        {KIT.filter((k) => !k.admin || isAdmin).map((k) => (
          <button key={k.label} type="button" className={`dk-home-kit-card is-${k.tone}`} onClick={() => go(k.href)}>
            <span className="dk-home-kit-icon"><k.icon size={18} /></span>
            <span className="dk-home-kit-text">
              <strong>{k.label}</strong>
              <span>{k.desc}</span>
            </span>
          </button>
        ))}
      </div>

      <style>{`
        .dk-home-head { display: flex; align-items: center; gap: 14px; min-width: 0; }
        .dk-home-chip {
          width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center;
          background: #14244F; color: #fff; flex: none;
        }
        .dk-home-bento { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        .dk-home-cta {
          position: relative; overflow: hidden; background: #14244F; color: #fff; border-radius: var(--radius, 16px);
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
        .dk-home-cta p { color: #BDBDBD; max-width: 30ch; font-size: 14px; }
        .dk-home-go {
          margin-top: 16px; align-self: flex-start; position: relative; z-index: 1;
          display: inline-flex; align-items: center; gap: 8px; font: inherit; font-weight: 500;
          background: #fff; color: #111; border: 0; border-radius: 10px; padding: 9px 14px; cursor: pointer;
        }
        .dk-home-tile {
          display: flex; flex-direction: column; gap: 6px; text-align: left; font: inherit; color: var(--ink);
          background: var(--panel); border: 0; border-radius: var(--radius, 16px); padding: 18px 20px;
          cursor: pointer; min-width: 0;
        }
        .dk-home-tile:hover { box-shadow: 0 0 0 1px rgba(17, 17, 17, .12); }
        .dk-home-row { flex-direction: row; align-items: center; gap: 16px; }
        .dk-home-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
        .dk-home-label {
          display: flex; justify-content: space-between; align-items: center; gap: 8px;
          font-size: 13px; color: var(--muted); font-weight: 500;
        }
        .dk-home-icon {
          width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; color: #fff; flex: none;
        }
        .dk-home-icon.is-red { background: var(--red); }
        .dk-home-icon.is-green { background: #15803D; }
        .dk-home-icon.is-blue { background: #2F6FD0; }
        .dk-home-big { font-size: 34px; font-weight: 600; line-height: 1.1; }
        .dk-home-mid { font-size: 20px; font-weight: 600; line-height: 1.25; }
        .dk-home-sub { font-size: 13px; color: var(--muted); }
        .dk-home-sub.is-red, .dk-home-figure.is-loss { color: var(--red); font-weight: 600; }
        .dk-home-sub.is-green { color: #15803D; font-weight: 600; }
        .dk-home-sub.is-orange { color: #B45309; font-weight: 600; }
        .dk-home-figure.is-profit { color: var(--green); font-weight: 600; }
        .dk-home-ring {
          width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; flex: none; position: relative;
        }
        .dk-home-ring::before {
          content: ""; grid-area: 1 / 1; width: 50px; height: 50px; border-radius: 50%; background: var(--panel);
        }
        .dk-home-ring b { grid-area: 1 / 1; font-size: 14px; font-weight: 600; z-index: 1; }
        .dk-home-mot {
          width: 64px; height: 64px; border-radius: 18px; display: grid; place-items: center; color: #fff;
          background: #B45309; flex: none;
        }
        .dk-home-invest {
          position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 14px; text-align: left;
          font: inherit; color: #fff; background: #1E3470; border: 0; border-radius: var(--radius, 16px); padding: 20px; cursor: pointer;
        }
        .dk-home-invest::after {
          content: ""; position: absolute; right: -60px; top: -90px; width: 220px; height: 220px;
          border-radius: 50%; background: rgba(255, 255, 255, .06); pointer-events: none;
        }
        .dk-home-invest-h { display: flex; align-items: center; gap: 12px; }
        .dk-home-invest-h b { display: block; font-weight: 500; font-size: 17px; }
        .dk-home-invest-h small, .dk-home-invest-d small { color: #C9D2E8; font-size: 13px; }
        .dk-home-invest-go { margin-left: auto; position: relative; z-index: 1; }
        .dk-home-invest-g { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; position: relative; z-index: 1; }
        .dk-home-invest-d { display: flex; flex-direction: column; gap: 2px; background: rgba(255, 255, 255, .09); border-radius: 12px; padding: 12px 14px; min-width: 0; }
        .dk-home-invest-d strong { font-size: 24px; font-weight: 600; }
        .dk-home-invest-note { font-size: 13px; color: #FCD34D; }
        .dk-home-inv { display: inline-flex; gap: 8px; align-items: center; }
        .dk-home-inv.is-void { color: var(--muted); text-decoration: line-through; }
        .dk-home-kit-head { font-size: 16px; font-weight: 500; margin-top: 4px; }
        .dk-home-kit { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
        .dk-home-kit-card {
          display: flex; gap: 14px; align-items: flex-start; text-align: left; font: inherit; color: var(--ink);
          border: 0; border-radius: var(--radius, 16px); padding: 16px; cursor: pointer; min-width: 0;
        }
        .dk-home-kit-card:hover { box-shadow: 0 0 0 1px rgba(17, 17, 17, .12); }
        .dk-home-kit-card.is-blue { background: #EEF4FF; }
        .dk-home-kit-card.is-navy { background: #EEF0F8; }
        .dk-home-kit-card.is-green { background: #EDF7F0; }
        .dk-home-kit-card.is-amber { background: #FDF5E8; }
        .dk-home-kit-icon {
          width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; color: #fff; flex: none;
        }
        .is-blue .dk-home-kit-icon { background: #2F6FD0; }
        .is-navy .dk-home-kit-icon { background: #14244F; }
        .is-green .dk-home-kit-icon { background: #15803D; }
        .is-amber .dk-home-kit-icon { background: #B45309; }
        .dk-home-kit-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .dk-home-kit-text strong { font-weight: 500; font-size: 15px; }
        .dk-home-kit-text span { font-size: 13px; color: var(--muted); }
        @media (max-width: 1000px) {
          .dk-home-kit { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 800px) {
          .dk-home-bento { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .dk-home-cta { grid-column: 1 / -1; }
        }
        @media (max-width: 560px) {
          .dk-home-bento, .dk-home-kit, .dk-home-invest-g { grid-template-columns: minmax(0, 1fr); }
          .dk-home-cta { grid-column: auto; }
          .dk-home-chip { width: 40px; height: 40px; border-radius: 12px; }
        }
      `}</style>
    </div>
  );
}

// Each director's total from the Investments page, in the navy style of the Price up a car card.
function InvestTile({ s }) {
  const t = s.totals || [];
  return (
    <button type="button" className="dk-home-invest" onClick={() => go("/admin/invest")}>
      <span className="dk-home-invest-h">
        <span className="dk-home-cta-icon"><HandCoins size={18} /></span>
        <span><b>Investments</b><small>Total from sold cars and shared costs</small></span>
        <ArrowRight size={18} className="dk-home-invest-go" />
      </span>
      <span className="dk-home-invest-g">
        {(s.directors || []).map((name, i) => (
          <span key={i} className="dk-home-invest-d">
            <small>{name}</small>
            <strong className="num">{money(t[i]?.total || 0)}</strong>
            <small>{money(t[i]?.in_cars || 0)} still in unsold cars</small>
          </span>
        ))}
      </span>
      {s.unset > 0 && <span className="dk-home-invest-note">{plural(s.unset, "car")} in stock with no split set yet</span>}
    </button>
  );
}

// Page header: navy area chip, the title and the date.
function Header({ sub }) {
  return (
    <div className="dk-home-head">
      <span className="dk-home-chip" aria-hidden="true"><LayoutGrid size={22} /></span>
      <div>
        <h1>Dealer home</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
    </div>
  );
}
