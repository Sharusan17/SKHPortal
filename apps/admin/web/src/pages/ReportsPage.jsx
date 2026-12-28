import { useState } from "react";
import { Car, Download, Landmark, PiggyBank, TrendingUp } from "lucide-react";
import { Alert, Button, Card, PageHeader, Segmented, StatCard, useLoad } from "../components/ui.jsx";
import { useApp } from "../context.js";
import { api } from "../api.js";
import { money, plural, ukDate } from "../format.js";

const SPLITS = [{ value: "month", label: "By month" }, { value: "quarter", label: "By VAT quarter" },
  { value: "car", label: "By car" }];

// The By car table: [key, heading, "minus" for money going out, "total" for the profit].
const CAR_COLS = [
  ["sale_price", "Sale price"],
  ["vat", "VAT", "minus"],
  ["sale_net", "Sale before VAT"],
  ["cost", "Car cost", "minus"],
  ["expenses", "Expenses", "minus"],
  ["profit", "Profit", "total"],
];

// [key, label, how it's shown]: "sub" a line that feeds the total below it, "total" a result line
// (bold, green or red), "minus" shown as money going out.
const SECTIONS = [
  {
    title: "Profit and loss", icon: TrendingUp,
    note: "Before tax, with VAT left out: VAT charged belongs to HMRC and VAT reclaimed comes back.",
    rows: [
      ["car_sales", "Car sales, without VAT"],
      ["cars_cost", "Cost of the cars sold", "minus"],
      ["car_expenses", "Expenses on those cars", "minus"],
      ["car_profit", "Profit on cars", "total"],
      ["running_costs", "Running costs (not tied to a car)", "minus"],
      ["other_income", "Other income, delivery and accessories"],
      ["net_profit", "Net profit before tax", "total"],
    ],
  },
  {
    title: "VAT", icon: Landmark,
    note: "For the dates in each column, worked out the same way as the VAT return. Paid to HMRC is bank lines that mention HMRC.",
    rows: [
      ["vat_charged", "VAT charged on sales (Box 1)"],
      ["vat_reclaimed", "VAT reclaimed (Box 4)", "minus"],
      ["vat_owed", "VAT owed to HMRC (Box 5)", "total-plain"],
      ["paid_to_hmrc", "Paid to HMRC"],
    ],
  },
  {
    title: "Cash flow", icon: PiggyBank,
    note: "The bank as it happened, VAT included. Cash after VAT is the net cash once the VAT owed for these dates is settled with HMRC.",
    rows: [
      ["money_in", "Money in"],
      ["money_out", "Money out", "minus"],
      ["net_cash", "Net cash flow", "total"],
      ["cash_after_vat", "Cash after paying HMRC", "total"],
    ],
  },
];

const tone = (v) => (Number(v) > 0 ? "var(--green)" : Number(v) < 0 ? "var(--red)" : undefined);
const show = (v, kind) => (kind === "minus" && Number(v) ? `-${money(Math.abs(Number(v)))}` : money(v));

// Profit and loss, VAT and cash flow for the period picked at the top, by month or VAT quarter.
export default function ReportsPage() {
  const { period, version, site } = useApp();
  const [by, setBy] = useState("month");
  const load = useLoad(() => api.get("/admin/api/report", { p: period.id, by }), [period.id, by, version]);
  const d = load.data && (load.data.by === "car") === (by === "car") ? load.data : null;
  const cols = d?.columns ? [...d.columns, { ...d.total, label: "Total", isTotal: true }] : [];

  const csv = () => {
    const num = (v, kind) => (v === null || v === undefined ? "" : (kind === "minus" ? -Number(v) : Number(v)).toFixed(2));
    const lines = [];
    if (by === "car") {
      lines.push(["Reg", "Car", "Sold", "Scheme", ...CAR_COLS.map(([, h]) => h)]);
      d.cars.forEach((r) => lines.push([r.reg, r.make_model, ukDate(r.sale_date), r.scheme,
        ...CAR_COLS.map(([k, , kind]) => num(r[k], kind))]));
      lines.push(["Total", plural(d.total.cars_sold, "car"), "", "", ...CAR_COLS.map(([k, , kind]) => num(d.total[k], kind))]);
    } else {
      lines.push(["", ...cols.map((c) => c.label)]);
      SECTIONS.forEach((s) => {
        lines.push([s.title]);
        s.rows.forEach(([k, label, kind]) => lines.push([label, ...cols.map((c) => num(c[k], kind))]));
      });
    }
    const text = lines.map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = `report-${period.label.replace(/[^\w-]+/g, "-")}-${by}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="stack">
      <PageHeader title="Reports" subtitle={`${period.label} · profit and loss, VAT and cash flow`}
        actions={
          <>
            <Segmented ariaLabel="Split by" options={SPLITS} value={by} onChange={setBy} />
            <Button icon={Download} disabled={!d} onClick={csv}>Download CSV</Button>
          </>
        } />
      {load.error && <Alert tone="error">{load.error.message}</Alert>}
      {!d && !load.error && <p className="muted">Loading…</p>}
      {site?.business === "ace" && d && (d.columns || d.cars).length > 0 && <Figures d={d} label={period.label} />}
      {d && by === "car" && <CarTable d={d} />}
      {d?.columns && d.columns.length === 0 && <Alert tone="info">Nothing to show for {period.label}.</Alert>}
      {d?.columns && d.columns.length > 0 && SECTIONS.map((s) => (
        <Card key={s.title} title={s.title} icon={s.icon}>
          <p className="small muted" style={{ marginTop: -6 }}>{s.note}</p>
          <div className="table-wrap report-wrap">
            <table className="table report-table">
              <thead>
                <tr>
                  <th />
                  {cols.map((c) => <th key={c.label} className={`r ${c.isTotal ? "report-total" : ""}`}>{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {s.rows.map(([k, label, kind]) => (
                  <tr key={k} className={kind?.startsWith("total") ? "report-sum" : ""}>
                    <td>{label}</td>
                    {cols.map((c) => (
                      <td key={c.label} className={`r ${c.isTotal ? "report-total" : ""}`}
                        style={{ color: kind === "total" ? tone(c[k]) : undefined }}>
                        {show(c[k], kind)}
                      </td>
                    ))}
                  </tr>
                ))}
                {s.title === "Profit and loss" && (
                  <tr className="report-note-row">
                    <td>Cars sold</td>
                    {cols.map((c) => <td key={c.label} className={`r ${c.isTotal ? "report-total" : ""}`}>{c.cars_sold}</td>)}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
      {d?.columns && d.columns.length > 0 && (
        <p className="small muted">
          {plural(d.columns.length, by === "month" ? "month" : "quarter")} from the period picked at the top, up to today.
          Cash flow counts bank lines only (cash and personal-card expenses aren't in the bank).
        </p>
      )}
    </div>
  );
}

// The period's totals along the top (ACE's look), straight from the Total column or row below.
function Figures({ d, label }) {
  const t = d.total;
  const [sales, salesNote, profit, vat, vatName] = d.columns
    ? [t.car_sales, "Without VAT", t.car_profit, t.vat_owed, "VAT owed to HMRC"] : [t.sale_price, "VAT included", t.profit, t.vat, "VAT on the cars"];
  return (
    <div className="grid-4 figs">
      <StatCard label="Car sales" sub={salesNote} value={money(sales)} />
      <StatCard mood={Number(profit) > 0 ? "good" : Number(profit) < 0 ? "bad" : ""} label="Profit on cars" sub={label} value={money(profit)} />
      <StatCard label={vatName} sub={label} value={money(vat)} />
      <StatCard mood="count" label="Cars sold" sub={label} value={t.cars_sold} />
    </div>
  );
}

// One row per car sold in the period: what it sold for, the VAT, what it cost and the profit.
function CarTable({ d }) {
  if (!d.cars.length) return <Alert tone="info">No cars sold in {d.period.label}.</Alert>;
  const cell = (v, kind) => (v === null || v === undefined ? <span className="muted">-</span> : show(v, kind));
  return (
    <Card title="Profit by car" icon={Car}>
      <p className="small muted" style={{ marginTop: -6 }}>
        Each car sold in {d.period.label}. Sale price includes VAT, after any discount by credit note; car cost
        and expenses leave out VAT reclaimed. The totals match the profit and loss by month.
      </p>
      <div className="table-wrap report-wrap">
        <table className="table report-table">
          <thead>
            <tr>
              <th>Car</th>
              <th>Sold</th>
              {CAR_COLS.map(([k, h]) => <th key={k} className="r">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {d.cars.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.reg || "No reg"}</strong>
                  <div className="small muted">{[r.make_model, r.scheme].filter(Boolean).join(" · ")}</div>
                </td>
                <td>{ukDate(r.sale_date)}</td>
                {CAR_COLS.map(([k, , kind]) => (
                  <td key={k} className="r" style={{ color: kind === "total" ? tone(r[k]) : undefined }}>
                    {cell(r[k], kind)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="report-sum">
              <td>Total</td>
              <td>{plural(d.total.cars_sold, "car")}</td>
              {CAR_COLS.map(([k, , kind]) => (
                <td key={k} className="r report-total" style={{ color: kind === "total" ? tone(d.total[k]) : undefined }}>
                  {show(d.total[k], kind)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {d.cars.some((r) => r.profit === null) && (
        <p className="small muted">A dash means the purchase price isn't in the stock book yet, so the profit can't be worked out.</p>
      )}
    </Card>
  );
}
