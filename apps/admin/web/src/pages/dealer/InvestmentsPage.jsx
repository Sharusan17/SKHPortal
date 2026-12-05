import { useEffect, useMemo, useState } from "react";
import { HandCoins, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { Alert, Badge, Button, Empty, Field, Input, MoneyInput, Segmented, Select, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, plural, shortDate, todayIso } from "../../format.js";

const n = (v) => Number(v) || 0;
const pct = (f) => `${Math.round(f * 100)}%`;
const tone = (v) => (n(v) < 0 ? "is-loss" : "is-profit");

// Two-colour bar: the first director's share in navy, the second's in light blue.
function SplitBar({ a, tall }) {
  return (
    <div className={`dk-inv-bar ${tall ? "is-tall" : ""}`} role="img" aria-label={`${pct(a)} and ${pct(1 - a)}`}>
      <i style={{ width: `${a * 100}%` }} /><i style={{ width: `${(1 - a) * 100}%` }} />
    </div>
  );
}

export default function InvestmentsPage() {
  const { version, isAdmin } = useApp();
  const load = useLoad(() => api.get("/admin/api/investments"), [version]);
  const [data, setData] = useState(null);
  const [selId, setSelId] = useState(null);
  const [show, setShow] = useState("stock");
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
  return <Investments data={data} setData={setData} reload={load.reload}
    selId={selId} setSelId={setSelId} show={show} setShow={setShow} />;
}

function Investments({ data, setData, reload, selId, setSelId, show, setShow }) {
  const [run, busy] = useAction();
  const [d0, d1] = data.directors;
  const cars = data.cars;
  const shown = useMemo(() => cars.filter((c) => show === "all" || (show === "sold" ? c.sold : !c.sold)), [cars, show]);
  const sel = cars.find((c) => c.car_id === selId) || shown[0] || cars[0];
  const t = data.totals;
  const totalIn = cars.reduce((s, c) => s + n(c.money_in), 0);
  const aIn = cars.reduce((s, c) => s + n(c.money_in) * n(c.share_a), 0);
  const unsold = cars.filter((c) => !c.sold);
  const sold = cars.filter((c) => c.sold);

  const saveSplit = async (car, a) => {
    const share = Math.min(1, Math.max(0, a));
    // Show it straight away, then save; totals come back from the server.
    setData((d) => ({ ...d, cars: d.cars.map((c) => (c.car_id === car.car_id ? { ...c, share_a: String(share), split_set: true } : c)) }));
    const res = await run(() => api.put(`/admin/api/investments/cars/${car.car_id}`, { share_a: share.toFixed(4) }), { quiet: true });
    if (res) reload();
  };

  return (
    <div className="stack dk-inv">
      <Header actions={<Names directors={data.directors} onSaved={reload} />} />

      <div className="dk-inv-dirs">
        {t.map((d, i) => (
          <section key={i} className={`dk-inv-dir ${i ? "is-alt" : ""}`} aria-label={data.directors[i]}>
            <div className="dk-inv-dir-h">
              <span className="dk-inv-av">{initials(data.directors[i])}</span>
              <div>
                <b>{data.directors[i]}</b>
                <span>{plural(d.cars, "car")} · {pct(totalIn ? (i ? 1 - aIn / totalIn : aIn / totalIn) : 0)} of all money put in</span>
              </div>
            </div>
            <span className="dk-inv-k">Total from sold cars and shared costs</span>
            <strong className="dk-inv-big num">{money(d.total)}</strong>
            <div className="dk-inv-rows">
              <div><span>Back from sold cars, money in plus profit</span><b className="num">{money(d.back)}</b></div>
              <div><span>Shared costs paid, less their share</span><b className="num">{money(n(d.cost_paid) - n(d.cost_share))}</b></div>
            </div>
            <div className="dk-inv-foot">
              <div><span>Still in unsold cars</span><b className="num">{money(d.in_cars)}</b></div>
              <div><span>Profit earned</span><b className={`num ${n(d.profit) < 0 ? "is-neg" : "is-pos"}`}>{money(d.profit)}</b></div>
            </div>
          </section>
        ))}
      </div>

      <div className="dk-inv-tiles">
        <div className="dk-inv-tile"><span>Money in unsold cars</span><b className="num">{money(n(t[0].in_cars) + n(t[1].in_cars))}</b><small>{plural(unsold.length, "car")}</small></div>
        <div className="dk-inv-tile"><span>Profit from sold cars</span><b className={`num dk-inv-fig ${tone(n(t[0].profit) + n(t[1].profit))}`}>{money(n(t[0].profit) + n(t[1].profit))}</b><small>{plural(sold.length, "car")}, after VAT and costs</small></div>
        <div className="dk-inv-tile"><span>Shared costs</span><b className="num">{money(data.costs.reduce((s, x) => s + n(x.amount), 0))}</b><small>Not linked to a car</small></div>
      </div>

      <div className="dk-inv-grid">
        <section className="panel dk-inv-cars">
          <div className="dk-inv-ph">
            <h3>Cars and who paid</h3>
            <Segmented ariaLabel="Which cars" value={show} onChange={setShow}
              options={[{ value: "stock", label: "In stock" }, { value: "sold", label: "Sold" }, { value: "all", label: "All" }]} />
          </div>
          {shown.length ? (
            <div className="dk-inv-tw">
              <table className="dk-inv-t">
                <thead><tr><th>Car</th><th className="r">Money in</th><th>Split</th><th className="r">{d0}</th><th className="r">{d1}</th><th className="r">Profit</th></tr></thead>
                <tbody>
                  {shown.map((c) => {
                    const a = n(c.share_a), mi = n(c.money_in);
                    return (
                      <tr key={c.car_id} className={sel && c.car_id === sel.car_id ? "is-on" : ""} tabIndex={0}
                        onClick={() => setSelId(c.car_id)} onKeyDown={(e) => { if (e.key === "Enter") setSelId(c.car_id); }}>
                        <td>
                          <span className="plate">{c.reg || "No reg"}</span>
                          <div className="muted small">{c.make_model}{c.sold ? ` · sold ${shortDate(c.sale_date)}` : ""}</div>
                        </td>
                        <td className="r num">{money(mi)}</td>
                        <td style={{ minWidth: 130 }}>
                          <SplitBar a={a} />
                          <div className="dk-inv-pcts small"><span>{pct(a)}</span>{!c.split_set && <Badge tone="gray">Not set</Badge>}<span>{pct(1 - a)}</span></div>
                        </td>
                        <td className="r num">{money(mi * a)}</td>
                        <td className="r num">{money(mi * (1 - a))}</td>
                        <td className={`r num dk-inv-fig ${c.sold ? tone(c.profit) : ""}`}>{c.sold ? money(c.profit) : <span className="muted">In stock</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title={show === "sold" ? "No sold cars yet" : "No cars in stock"} />}
        </section>

        {sel ? <SplitCar key={sel.car_id} car={sel} cars={cars} directors={data.directors}
          onPick={setSelId} onSplit={(a) => saveSplit(sel, a)} busy={busy} /> : <section className="panel"><Empty title="No cars yet" /></section>}
      </div>

      <SharedCosts costs={data.costs} directors={data.directors} onChanged={reload} />
    </div>
  );
}

const initials = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

function Header({ actions }) {
  return (
    <div className="dk-inv-head">
      <span className="dk-inv-chip" aria-hidden="true"><HandCoins size={22} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1>Investments</h1>
        <p className="muted">Who put money into each car, and what each of you has made.</p>
      </div>
      {actions}
      <InvStyles />
    </div>
  );
}

function SplitCar({ car, cars, directors, onPick, onSplit, busy }) {
  const a = n(car.share_a), b = 1 - a;
  const buy = car.lines.find((l) => l.kind === "buy");
  const buyAmt = n(buy?.amount);
  const [typed, setTyped] = useState(null); // [slot, text] while one box is being edited
  const shown = (slot) => (typed && typed[0] === slot ? typed[1] : (buyAmt * (slot ? b : a)).toFixed(2));
  const commit = (slot, text) => {
    setTyped(null);
    if (!buyAmt) return;
    const v = Math.min(buyAmt, Math.max(0, n(text)));
    onSplit(slot ? 1 - v / buyAmt : v / buyAmt);
  };
  const costs = car.lines.filter((l) => l.kind !== "buy");
  const costTotal = costs.reduce((s, l) => s + n(l.amount), 0);
  const mi = n(car.money_in), p = n(car.profit);
  const Line = ({ label, note, amount, cls = "", fig }) => (
    <tr className={cls}>
      <td>{label}{note && <div className="muted small">{note}</div>}</td>
      <td className={`r num ${fig || ""}`}>{money(amount)}</td>
      <td className={`r num ${fig || ""}`}>{money(amount * a)}</td>
      <td className={`r num ${fig || ""}`}>{money(amount * b)}</td>
    </tr>
  );
  return (
    <section className="panel dk-inv-edit" aria-label="Split a car">
      <div className="dk-inv-edit-h">
        <h3>Split a car</h3>
        <Select aria-label="Choose a car" value={String(car.car_id)} onChange={(v) => onPick(Number(v))}
          options={cars.map((c) => ({ value: String(c.car_id), label: `${c.reg || "No reg"} · ${c.make_model}${c.sold ? " (sold)" : ""}` }))} />
      </div>
      <div className="dk-inv-edit-b">
        <div className="muted small">
          {car.make_model}{car.purchase_date ? ` · bought ${shortDate(car.purchase_date)}` : ""} · {car.sold ? `sold ${shortDate(car.sale_date)}` : "in stock"}
        </div>
        {!car.complete && <Alert tone="info" title="No buy price yet">Add the buy price in the Stock Book to split this car by amount.</Alert>}
        <div className="dk-inv-two">
          {directors.map((name, slot) => (
            <Field key={slot} label={`${name} put in, buy price`}>
              <MoneyInput value={shown(slot)} disabled={!buyAmt || busy}
                onChange={(v) => setTyped([slot, v])} onBlur={(e) => commit(slot, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
            </Field>
          ))}
        </div>
        <SplitBar a={a} tall />
        <div className="dk-inv-pcts"><b>{directors[0]} {pct(a)}</b><b>{directors[1]} {pct(b)}</b></div>
        <div className="dk-inv-presets">
          {[[1, `All ${directors[0]}`], [0.5, "50/50"], [0.6, "60/40"], [0.4, "40/60"], [0, `All ${directors[1]}`]].map(([v, l]) => (
            <Button key={l} size="sm" disabled={busy} className={Math.abs(a - v) < 0.00005 ? "is-picked" : ""} onClick={() => onSplit(v)}>{l}</Button>
          ))}
        </div>
        <div className="dk-inv-tw">
          <table className="dk-inv-lines">
            <thead><tr><th>Everything on this car</th><th className="r">Amount</th><th className="r">{directors[0]}</th><th className="r">{directors[1]}</th></tr></thead>
            <tbody>
              {buy && <Line label="Buy price" note={buy.note} amount={buyAmt} />}
              {costs.map((l, i) => <Line key={i} label={l.label} note={l.note ? shortDate(l.note) : ""} amount={n(l.amount)} />)}
              {costs.length > 0 && <Line label={`Expenses, ${plural(costs.length, "item")}`} amount={costTotal} cls="is-sub" />}
              <Line label="Total money in" amount={mi} cls="is-tot" />
              {car.sold ? (
                <>
                  <Line label="Sale price" note={`Sold ${shortDate(car.sale_date)}`} amount={n(car.takings)} />
                  <Line label="VAT on the sale" amount={-n(car.vat_due)} />
                  <Line label="Profit" amount={p} cls="is-tot is-profit-row" fig={`dk-inv-fig ${tone(p)}`} />
                  <Line label="Paid back, money in plus profit" amount={mi + p} cls="is-tot" />
                </>
              ) : (
                <tr className="is-sub"><td colSpan={4} className="muted small">Sale, VAT and profit show here when the car sells.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="dk-inv-note"><Wallet size={15} />Every expense linked to this car in the Stock Book is split the same way as the buy price. Amounts are after any VAT you reclaim, the same as the car's profit.</p>
      </div>
    </section>
  );
}

function SharedCosts({ costs, directors, onChanged }) {
  const [run, busy] = useAction();
  const blank = { what: "", amount: "", paid_by: "0", share_a: "0.5", cost_date: todayIso() };
  const [f, setF] = useState(blank);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: typeof v === "object" && v?.target ? v.target.value : v }));
  const add = async (e) => {
    e.preventDefault();
    const res = await run(() => api.post("/admin/api/investments/costs", { ...f, paid_by: Number(f.paid_by) }), { quiet: true });
    if (res) { setF(blank); onChanged(); }
  };
  const del = async (c) => {
    if (!window.confirm(`Delete "${c.what}"?`)) return;
    const res = await run(() => api.del(`/admin/api/investments/costs/${c.id}`));
    if (res) onChanged();
  };
  const splits = [
    { value: "0.5", label: "50/50" }, { value: "0.6", label: "60/40" }, { value: "0.4", label: "40/60" },
    { value: "1", label: `All ${directors[0]}` }, { value: "0", label: `All ${directors[1]}` },
  ];
  return (
    <section className="panel dk-inv-costs">
      <div className="dk-inv-ph"><h3>Shared costs</h3><span className="muted small">Costs you both pay towards that aren't for one car</span></div>
      {costs.length ? costs.map((c) => {
        const a = n(c.share_a);
        return (
          <div key={c.id} className="dk-inv-cost">
            <span className="dk-inv-cost-ic"><Wallet size={16} /></span>
            <div className="dk-inv-cost-m">
              <b>{c.what}</b>
              <span className="muted small">{shortDate(c.cost_date)} · paid by {directors[c.paid_by]} · {directors[0]} {money(n(c.amount) * a)}, {directors[1]} {money(n(c.amount) * (1 - a))}</span>
            </div>
            <b className="num">{money(c.amount)}</b>
            <button type="button" className="dk-inv-del" aria-label={`Delete ${c.what}`} disabled={busy} onClick={() => del(c)}><Trash2 size={15} /></button>
          </div>
        );
      }) : <Empty title="No shared costs yet">Add things like insurance or advertising that you both pay towards.</Empty>}
      <form className="dk-inv-form" onSubmit={add}>
        <b className="small">Add a shared cost</b>
        <div className="dk-inv-form-g">
          <Field label="What for"><Input value={f.what} onChange={set("what")} placeholder="Trade insurance" required /></Field>
          <Field label="Amount"><MoneyInput value={f.amount} onChange={set("amount")} required /></Field>
          <Field label="Date"><Input type="date" value={f.cost_date} onChange={set("cost_date")} /></Field>
          <Field label="Paid by"><Select value={f.paid_by} onChange={set("paid_by")} options={directors.map((d, i) => ({ value: String(i), label: d }))} /></Field>
          <Field label="Split"><Select value={f.share_a} onChange={set("share_a")} options={splits} /></Field>
        </div>
        <div><Button variant="primary" icon={Plus} busy={busy} type="submit">Add cost</Button></div>
      </form>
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
      .dk-inv-dir { position: relative; overflow: hidden; background: #14244F; color: #fff; border-radius: var(--radius, 16px); padding: 22px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .dk-inv-dir.is-alt { background: #1E3470; }
      .dk-inv-dir::after { content: ""; position: absolute; right: -60px; top: -80px; width: 220px; height: 220px; border-radius: 50%; background: rgba(255,255,255,.06); pointer-events: none; }
      .dk-inv-dir-h { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; }
      .dk-inv-av { width: 40px; height: 40px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.7); display: grid; place-items: center; font-weight: 600; font-size: 14px; flex: none; }
      .dk-inv-dir-h b { display: block; font-weight: 500; font-size: 16px; }
      .dk-inv-dir-h span { font-size: 12px; color: #C9D2E8; }
      .dk-inv-k { font-size: 13px; color: #C9D2E8; }
      .dk-inv-big { font-size: clamp(26px, 3vw, 34px); font-weight: 600; line-height: 1.15; }
      .dk-inv-rows { display: grid; gap: 6px; margin-top: 8px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.16); }
      .dk-inv-rows div { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
      .dk-inv-rows span { color: #C9D2E8; }
      .dk-inv-foot { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; position: relative; z-index: 1; }
      .dk-inv-foot div { display: flex; flex-direction: column; gap: 2px; background: rgba(255,255,255,.09); border-radius: 12px; padding: 10px 12px; }
      .dk-inv-foot span { font-size: 12px; color: #C9D2E8; }
      .dk-inv-foot b { font-size: 16px; }
      .dk-inv-foot .is-pos { color: #86EFAC; } .dk-inv-foot .is-neg { color: #FCA5A5; }
      .dk-inv-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
      .dk-inv-tile { background: var(--panel); border-radius: var(--radius, 16px); padding: 16px 20px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .dk-inv-tile span, .dk-inv-tile small { color: var(--muted); font-size: 13px; }
      .dk-inv-tile b { font-size: 22px; font-weight: 600; }
      .dk-inv-fig.is-profit { color: var(--green); font-weight: 600; } .dk-inv-fig.is-loss { color: var(--red); font-weight: 600; }
      .dk-inv-grid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 16px; align-items: start; }
      .dk-inv-ph { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 4px 0 12px; }
      .dk-inv-ph h3, .dk-inv-edit-h h3 { font-size: 16px; font-weight: 500; }
      .dk-inv-tw { overflow-x: auto; }
      .dk-inv-t, .dk-inv-lines { width: 100%; border-collapse: collapse; font-size: 14px; }
      .dk-inv-t th, .dk-inv-lines th { text-align: left; font-weight: 500; color: var(--muted); font-size: 12.5px; padding: 8px 10px; border-bottom: 1px solid var(--line, #EAEAEA); white-space: nowrap; }
      .dk-inv-t td, .dk-inv-lines td { padding: 10px; border-bottom: 1px solid var(--line, #EAEAEA); vertical-align: top; }
      .dk-inv-t .r, .dk-inv-lines .r { text-align: right; white-space: nowrap; }
      .dk-inv-t tbody tr { cursor: pointer; }
      .dk-inv-t tbody tr:hover { background: var(--panel-2); }
      .dk-inv-t tbody tr.is-on { background: #EEF0F8; box-shadow: inset 3px 0 0 #14244F; }
      .dk-inv-bar { display: flex; gap: 2px; height: 8px; border-radius: 999px; overflow: hidden; background: var(--panel-2); }
      .dk-inv-bar.is-tall { height: 12px; }
      .dk-inv-bar i { display: block; height: 100%; } .dk-inv-bar i:first-child { background: #14244F; } .dk-inv-bar i:last-child { background: #7FA2F0; }
      .dk-inv-pcts { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-top: 4px; color: var(--ink-2, #333); }
      .dk-inv-edit { padding: 0; overflow: hidden; }
      .dk-inv-edit-h { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 20px; background: #EEF0F8; border-bottom: 1px solid #DDE1EE; }
      .dk-inv-edit-h .input { max-width: 280px; }
      .dk-inv-edit-b { padding: 16px 20px 20px; display: grid; gap: 14px; }
      .dk-inv-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .dk-inv-presets { display: flex; gap: 8px; flex-wrap: wrap; }
      .dk-inv-presets .is-picked { background: #14244F; color: #fff; border-color: #14244F; }
      .dk-inv-lines tr.is-sub td { background: var(--panel-2); }
      .dk-inv-lines tr.is-tot td { font-weight: 600; border-top: 1.5px solid var(--ink); }
      .dk-inv-lines tr.is-profit-row td { font-size: 15px; }
      .dk-inv-note { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: var(--muted); background: var(--panel-2); border-radius: 12px; padding: 10px 12px; }
      .dk-inv-note svg { flex: none; margin-top: 2px; }
      .dk-inv-cost { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line, #EAEAEA); }
      .dk-inv-cost-ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: #EEF0F8; color: #14244F; flex: none; }
      .dk-inv-cost-m { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .dk-inv-cost-m b { font-weight: 500; }
      .dk-inv-del { border: 0; background: none; color: var(--muted); cursor: pointer; padding: 6px; border-radius: 8px; }
      .dk-inv-del:hover { background: var(--panel-2); color: var(--red); }
      .dk-inv-form { display: grid; gap: 10px; margin-top: 8px; padding: 16px; border-radius: 14px; background: var(--panel-2); }
      .dk-inv-form-g { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1fr; gap: 10px; }
      @media (max-width: 1100px) { .dk-inv-grid { grid-template-columns: minmax(0, 1fr); } .dk-inv-form-g { grid-template-columns: 1fr 1fr; } }
      @media (max-width: 760px) { .dk-inv-dirs, .dk-inv-tiles { grid-template-columns: minmax(0, 1fr); } }
      @media (max-width: 520px) { .dk-inv-two, .dk-inv-form-g { grid-template-columns: minmax(0, 1fr); } }
    `}</style>
  );
}
