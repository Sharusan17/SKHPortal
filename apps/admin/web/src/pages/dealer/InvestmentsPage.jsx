import { useEffect, useMemo, useState } from "react";
import { ChevronDown, HandCoins, Pencil } from "lucide-react";
import { Alert, Badge, Button, Empty, Input, MoneyInput, Segmented, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, plural, shortDate } from "../../format.js";

const n = (v) => Number(v) || 0;
const pct = (f) => `${Math.round(f * 100)}%`;
const fig = (v) => (n(v) < 0 ? "is-loss" : "is-profit");
const initials = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

// The splits offered everywhere: the first director's share.
const presets = (dirs) => [[0.5, "50/50"], [0.6, "60/40"], [0.4, "40/60"], [1, `All ${dirs[0]}`], [0, `All ${dirs[1]}`]];

export default function InvestmentsPage() {
  const { version, isAdmin, period } = useApp();
  const load = useLoad(() => api.get("/admin/api/investments", { p: period.id }), [version, period.id]);
  const [data, setData] = useState(null);
  useEffect(() => { if (load.data) setData(load.data); }, [load.data]);

  if (!isAdmin) {
    return <div className="stack"><Header /><Alert tone="info" title="For admins only">Ask an admin to show you the investments.</Alert></div>;
  }
  if (!data) {
    return (
      <div className="stack">
        <Header />
        {load.error ? (
          <>
            <Alert tone="error" title="Could not load the investments">{load.error.message}</Alert>
            <div><Button onClick={load.reload}>Try again</Button></div>
          </>
        ) : <div style={{ height: 240, borderRadius: 16, background: "var(--panel-2)" }} aria-hidden="true" />}
      </div>
    );
  }
  return <Investments data={data} setData={setData} reload={load.reload} />;
}

function Investments({ data, setData, reload }) {
  const [tab, setTab] = useState("cars");
  const [run, busy] = useAction();
  const dirs = data.directors;
  const ns = data.not_split || {};

  // Show the new split at once, then save; the totals come back with the reload.
  const save = async (kind, id, share) => {
    const list = kind === "car" ? "cars" : "expenses";
    const idKey = kind === "car" ? "car_id" : "id";
    setData((d) => ({ ...d, [list]: d[list].map((x) => (x[idKey] === id ? { ...x, share_a: String(share), split_set: true } : x)) }));
    const url = kind === "car" ? `/admin/api/investments/cars/${id}` : `/admin/api/investments/expenses/${id}`;
    const res = await run(() => api.put(url, { share_a: share.toFixed(4) }), { quiet: true });
    if (res) reload();
  };

  return (
    <div className="stack dk-inv">
      <Header actions={<Names directors={dirs} onSaved={reload} />} />

      <div className="dk-inv-dirs">
        {data.totals.map((t, i) => (
          <section key={i} className={`dk-inv-dir ${i ? "is-alt" : ""}`} aria-label={dirs[i]}>
            <div className="dk-inv-dir-h">
              <span className="dk-inv-av">{initials(dirs[i])}</span>
              <b>{dirs[i]}</b>
            </div>
            <span className="dk-inv-k">Made so far</span>
            <strong className="dk-inv-big num">{money(t.made)}</strong>
            <div className="dk-inv-rows">
              <div><span>Profit from sold cars</span><b className="num">{money(t.profit)}</b></div>
              <div><span>Share of business expenses</span><b className="num">-{money(t.expenses)}</b></div>
              <div className="is-strong"><span>Still in unsold cars</span><b className="num">{money(t.in_cars)}</b></div>
            </div>
          </section>
        ))}
      </div>

      {(ns.cars > 0 || ns.expenses > 0) && (
        <Alert tone="info" title="Not split yet">
          {[ns.cars ? plural(ns.cars, "car") : "", ns.expenses ? plural(ns.expenses, "business expense") : ""].filter(Boolean).join(" and ")} {ns.cars + ns.expenses === 1 ? "is" : "are"} counted as 50/50 until you pick a split.
        </Alert>
      )}

      <Segmented ariaLabel="Show" value={tab} onChange={setTab}
        options={[{ value: "cars", label: `Cars (${data.cars.length})` }, { value: "expenses", label: "Business expenses" }]} />

      {tab === "cars"
        ? <Cars cars={data.cars} dirs={dirs} busy={busy} onSplit={(id, s) => save("car", id, s)} />
        : <Expenses rows={data.expenses} label={data.period} dirs={dirs} busy={busy} onSplit={(id, s) => save("expense", id, s)} />}
    </div>
  );
}

function Header({ actions }) {
  return (
    <div className="dk-inv-head">
      <span className="dk-inv-chip" aria-hidden="true"><HandCoins size={22} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1>Investments</h1>
        <p className="muted">What each of you put into every car, and what you've each made.</p>
      </div>
      {actions}
      <InvStyles />
    </div>
  );
}

function SplitBar({ a }) {
  return (
    <div className="dk-inv-bar" role="img" aria-label={`${pct(a)} and ${pct(1 - a)}`}>
      <i style={{ width: `${a * 100}%` }} /><i style={{ width: `${(1 - a) * 100}%` }} />
    </div>
  );
}

function Presets({ a, dirs, busy, onPick }) {
  return (
    <div className="dk-inv-presets">
      {presets(dirs).map(([v, l]) => (
        <button key={l} type="button" disabled={busy} className={Math.abs(a - v) < 0.00005 ? "is-on" : ""}
          onClick={() => onPick(v)}>{l}</button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- cars

function Cars({ cars, dirs, busy, onSplit }) {
  const [show, setShow] = useState("stock");
  const [open, setOpen] = useState(null);
  const shown = useMemo(() => cars.filter((c) => show === "all" || (show === "sold" ? c.sold : !c.sold)), [cars, show]);
  return (
    <section className="panel">
      <div className="dk-inv-ph">
        <span className="muted small">Click a car to see everything on it and change the split.</span>
        <Segmented ariaLabel="Which cars" value={show} onChange={setShow}
          options={[{ value: "stock", label: "In stock" }, { value: "sold", label: "Sold" }, { value: "all", label: "All" }]} />
      </div>
      {shown.length ? shown.map((c) => {
        const a = n(c.share_a), isOpen = open === c.car_id;
        return (
          <div key={c.car_id} className={`dk-inv-car ${isOpen ? "is-open" : ""}`}>
            <button type="button" className="dk-inv-car-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.car_id)}>
              <span className="dk-inv-car-name">
                <span className="plate">{c.reg || "No reg"}</span>
                <span className="muted small">{c.make_model}{c.sold ? ` · sold ${shortDate(c.sale_date)}` : ""}</span>
              </span>
              <span className="dk-inv-car-split">
                <SplitBar a={a} />
                <span className="small">{c.split_set ? `${pct(a)} / ${pct(1 - a)}` : <Badge tone="orange">Not split</Badge>}</span>
              </span>
              <span className="dk-inv-car-fig">
                <span className="muted small">{c.sold ? "Profit" : "Put in"}</span>
                <b className={`num ${c.sold ? fig(c.profit) : ""}`}>{money(c.sold ? c.profit : c.paid)}</b>
              </span>
              <ChevronDown size={18} className="dk-inv-chev" />
            </button>
            {isOpen && <CarDetail car={c} dirs={dirs} busy={busy} onSplit={(s) => onSplit(c.car_id, s)} />}
          </div>
        );
      }) : <Empty title={show === "sold" ? "No sold cars yet" : "No cars in stock"} />}
    </section>
  );
}

function CarDetail({ car, dirs, busy, onSplit }) {
  const a = n(car.share_a), b = 1 - a;
  const buy = car.lines.find((l) => l.label === "Buy price");
  const buyAmt = n(buy?.paid);
  const [typed, setTyped] = useState(null); // [slot, text] while a box is being typed in
  const shown = (slot) => (typed && typed[0] === slot ? typed[1] : (buyAmt * (slot ? b : a)).toFixed(2));
  const commit = (slot, text) => {
    setTyped(null);
    if (!buyAmt) return;
    const v = Math.min(buyAmt, Math.max(0, n(text)));
    onSplit(slot ? 1 - v / buyAmt : v / buyAmt);
  };
  const Row = ({ label, note, amount, cls = "", tone = "" }) => (
    <tr className={cls}>
      <td>{label}{note && <div className="muted small">{note}</div>}</td>
      <td className={`r num ${tone}`}>{money(amount)}</td>
      <td className={`r num ${tone}`}>{money(amount * a)}</td>
      <td className={`r num ${tone}`}>{money(amount * b)}</td>
    </tr>
  );
  const p = n(car.profit), cost = n(car.cost);
  return (
    <div className="dk-inv-detail">
      <div className="dk-inv-split">
        <div className="dk-inv-two">
          {dirs.map((name, slot) => (
            <label key={slot} className="field">
              <span className="field-label">{name} put in for the car</span>
              <MoneyInput value={shown(slot)} disabled={!buyAmt || busy}
                onChange={(v) => setTyped([slot, v])} onBlur={(e) => commit(slot, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
            </label>
          ))}
        </div>
        <Presets a={a} dirs={dirs} busy={busy} onPick={onSplit} />
        {!car.complete && <p className="muted small">Add the buy price in the Stock Book to split by amount.</p>}
      </div>
      <div className="dk-inv-tw">
        <table className="dk-inv-lines">
          <thead><tr><th>Everything on this car</th><th className="r">Amount</th><th className="r">{dirs[0]} {pct(a)}</th><th className="r">{dirs[1]} {pct(b)}</th></tr></thead>
          <tbody>
            {car.lines.map((l, i) => (
              <Row key={i} label={l.label}
                note={[l.note && /^\d{4}-/.test(l.note) ? shortDate(l.note) : l.note, n(l.vat) ? `includes ${money(l.vat)} VAT` : ""].filter(Boolean).join(" · ")}
                amount={n(l.paid)} />
            ))}
            <Row label="Paid out" amount={n(car.paid)} cls="is-tot" />
            {n(car.vat_back) > 0 && <Row label="VAT back from HMRC" note="Claimed on the VAT return" amount={-n(car.vat_back)} tone="is-profit" />}
            {n(car.vat_back) > 0 && <Row label="Cost after VAT back" amount={cost} cls="is-tot" />}
            {car.sold ? (
              <>
                <Row label="Sale price" note={`Sold ${shortDate(car.sale_date)}`} amount={n(car.takings)} />
                <Row label="VAT on the sale" note="Paid on the VAT return" amount={-n(car.vat_due)} />
                <Row label="Profit" amount={p} cls="is-tot is-big" tone={fig(p)} />
                <Row label="Back to you, cost plus profit" amount={cost + p} cls="is-sub" />
              </>
            ) : (
              <tr className="is-sub"><td colSpan={4} className="muted small">Sale, VAT on the sale and profit show here once it sells.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- business expenses

function Expenses({ rows, label, dirs, busy, onSplit }) {
  const total = rows.reduce((s, x) => s + n(x.cost), 0);
  return (
    <section className="panel">
      <div className="dk-inv-ph">
        <span className="muted small">Expenses not linked to a car · {label} · {money(total)} after VAT back. Change the period at the top.</span>
      </div>
      {rows.length ? rows.map((x) => {
        const a = n(x.share_a), cost = n(x.cost);
        return (
          <div key={x.id} className="dk-inv-exp">
            <div className="dk-inv-exp-m">
              <b>{x.description || "Expense"}</b>
              <span className="muted small">
                {shortDate(x.date)} · paid {money(x.paid)}{n(x.vat_back) ? `, ${money(x.vat_back)} VAT back` : ""}
              </span>
              <span className="small">
                {x.split_set ? <>{dirs[0]} {money(cost * a)} · {dirs[1]} {money(cost * (1 - a))}</> : <Badge tone="orange">Not split</Badge>}
              </span>
            </div>
            <b className="num dk-inv-exp-amt">{money(cost)}</b>
            <Presets a={x.split_set ? a : -1} dirs={dirs} busy={busy} onPick={(v) => onSplit(x.id, v)} />
          </div>
        );
      }) : <Empty title="No business expenses in this period">Expenses that aren't linked to a car show here.</Empty>}
    </section>
  );
}

function Names({ directors, onSaved }) {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState(directors);
  const [run, busy] = useAction();
  useEffect(() => setNames(directors), [directors]);
  if (!open) return <Button icon={Pencil} size="sm" onClick={() => setOpen(true)}>Directors' names</Button>;
  const save = async (e) => {
    e.preventDefault();
    const res = await run(() => api.put("/admin/api/investments/directors", { names }), { quiet: true });
    if (res) { setOpen(false); onSaved(); }
  };
  return (
    <form className="dk-inv-names" onSubmit={save}>
      {names.map((v, i) => (
        <Input key={i} aria-label={`Director ${i + 1}`} value={v} required
          onChange={(e) => setNames((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
      ))}
      <Button variant="primary" size="sm" busy={busy} type="submit">Save</Button>
      <Button size="sm" type="button" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}

function InvStyles() {
  return (
    <style>{`
      .dk-inv-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .dk-inv-chip { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; background: #14244F; color: #fff; flex: none; }
      .dk-inv-names { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
      .dk-inv-names .input { width: 160px; }
      .dk-inv-dirs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
      .dk-inv-dir { position: relative; overflow: hidden; background: #14244F; color: #fff; border-radius: var(--radius, 16px); padding: 22px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .dk-inv-dir.is-alt { background: #1E3470; }
      .dk-inv-dir::after { content: ""; position: absolute; right: -60px; top: -80px; width: 220px; height: 220px; border-radius: 50%; background: rgba(255,255,255,.06); pointer-events: none; }
      .dk-inv-dir-h { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; }
      .dk-inv-dir-h b { font-weight: 500; font-size: 16px; }
      .dk-inv-av { width: 40px; height: 40px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.7); display: grid; place-items: center; font-weight: 600; font-size: 14px; flex: none; }
      .dk-inv-k { font-size: 13px; color: #C9D2E8; }
      .dk-inv-big { font-size: clamp(28px, 3vw, 36px); font-weight: 600; line-height: 1.15; }
      .dk-inv-rows { display: grid; gap: 6px; margin-top: 10px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.16); position: relative; z-index: 1; }
      .dk-inv-rows div { display: flex; justify-content: space-between; gap: 12px; font-size: 13.5px; }
      .dk-inv-rows span { color: #C9D2E8; }
      .dk-inv-rows .is-strong { margin-top: 4px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.09); }
      .dk-inv-rows .is-strong span { color: #fff; }
      .dk-inv-ph { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding-bottom: 10px; }
      .dk-inv .plate { display: inline-block; background: #FFD23F; color: #111; font-weight: 600; letter-spacing: .03em; border-radius: 6px; padding: 1px 8px; font-size: 12.5px; white-space: nowrap; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
      .dk-inv-car { border-top: 1px solid var(--line, #EAEAEA); }
      .dk-inv-car.is-open { background: #F7F8FC; border-radius: 12px; }
      .dk-inv-car-row { width: 100%; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto 20px; gap: 16px; align-items: center; padding: 14px 10px; background: none; border: 0; font: inherit; color: var(--ink); text-align: left; cursor: pointer; border-radius: 12px; }
      .dk-inv-car-row:hover { background: var(--panel-2); }
      .dk-inv-car-name { display: flex; flex-direction: column; gap: 4px; min-width: 0; align-items: flex-start; }
      .dk-inv-car-split { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .dk-inv-car-fig { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; white-space: nowrap; }
      .dk-inv-car-fig b { font-size: 16px; }
      .dk-inv-chev { color: var(--muted); transition: transform .15s; }
      .is-open .dk-inv-chev { transform: rotate(180deg); }
      .dk-inv-bar { display: flex; gap: 2px; height: 8px; border-radius: 999px; overflow: hidden; background: var(--panel-2); }
      .dk-inv-bar i { display: block; height: 100%; } .dk-inv-bar i:first-child { background: #14244F; } .dk-inv-bar i:last-child { background: #7FA2F0; }
      .dk-inv-detail { padding: 4px 10px 16px; display: grid; gap: 14px; }
      .dk-inv-split { display: grid; gap: 10px; }
      .dk-inv-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .dk-inv-presets { display: flex; gap: 6px; flex-wrap: wrap; }
      .dk-inv-presets button { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line, #E2E2E2); background: #fff; color: var(--ink); cursor: pointer; }
      .dk-inv-presets button:hover { border-color: #14244F; }
      .dk-inv-presets button.is-on { background: #14244F; border-color: #14244F; color: #fff; }
      .dk-inv-presets button:disabled { opacity: .6; cursor: default; }
      .dk-inv-tw { overflow-x: auto; }
      .dk-inv-lines { width: 100%; border-collapse: collapse; font-size: 14px; background: #fff; border-radius: 12px; }
      .dk-inv-lines th { text-align: left; font-weight: 500; color: var(--muted); font-size: 12.5px; padding: 8px 10px; border-bottom: 1px solid var(--line, #EAEAEA); white-space: nowrap; }
      .dk-inv-lines td { padding: 9px 10px; border-bottom: 1px solid var(--line, #F0F0F0); vertical-align: top; }
      .dk-inv-lines .r { text-align: right; white-space: nowrap; }
      .dk-inv-lines tr.is-tot td { font-weight: 600; border-top: 1.5px solid var(--ink); }
      .dk-inv-lines tr.is-big td { font-size: 15.5px; }
      .dk-inv-lines tr.is-sub td { background: var(--panel-2); }
      .is-profit { color: var(--green); } .is-loss { color: var(--red); }
      .dk-inv-exp { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 16px; align-items: center; padding: 14px 4px; border-top: 1px solid var(--line, #EAEAEA); }
      .dk-inv-exp-m { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .dk-inv-exp-m b { font-weight: 500; }
      .dk-inv-exp-amt { font-size: 16px; }
      .dk-inv-exp .dk-inv-presets { grid-column: 1 / -1; }
      @media (max-width: 760px) { .dk-inv-dirs { grid-template-columns: minmax(0, 1fr); } }
      @media (max-width: 600px) {
        .dk-inv-car-row { grid-template-columns: minmax(0, 1fr) auto 20px; }
        .dk-inv-car-split { grid-column: 1 / -1; grid-row: 2; }
        .dk-inv-two { grid-template-columns: minmax(0, 1fr); }
      }
    `}</style>
  );
}
