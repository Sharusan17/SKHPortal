import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, HandCoins, Landmark, PiggyBank, Scale, X } from "lucide-react";
import { Alert, Badge, Button, Empty, MoneyInput, Segmented, useAction, useLoad } from "../../components/ui.jsx";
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
  const [who, setWho] = useState(null); // the director whose breakdown is open
  const [editCap, setEditCap] = useState(false);
  const cap = data.capital || [{ total: "0" }, { total: "0" }];
  const left = data.left || ["0", "0"];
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
      <Header />

      <div className="dk-inv-dirs">
        {data.totals.map((t, i) => (
          <button key={i} type="button" className={`dk-inv-dir ${i ? "is-alt" : ""} ${who === i ? "is-on" : ""}`}
            aria-expanded={who === i} aria-controls="dk-inv-who" onClick={() => setWho(who === i ? null : i)}>
            <div className="dk-inv-dir-h">
              <span className="dk-inv-av">{initials(dirs[i])}</span>
              <b>{dirs[i]}</b>
            </div>
            <span className="dk-inv-k">Left over to give</span>
            <strong className="dk-inv-big num">{money(left[i])}</strong>
            <div className="dk-inv-rows">
              <div><span>Capital put in</span><b className="num">{money(cap[i].total)}</b></div>
              <div><span>Profit from sold cars</span><b className="num">+{money(t.profit)}</b></div>
              <div><span>Share of business expenses</span><b className="num">-{money(t.expenses)}</b></div>
              <div><span>Still in unsold cars</span><b className="num">-{money(t.in_cars)}</b></div>
              <div className="is-strong"><span>Made so far</span><b className="num">{money(t.made)}</b></div>
            </div>
            <span className="dk-inv-see">{who === i ? "Hide" : "See"} everything for {dirs[i]} <ChevronDown size={15} /></span>
          </button>
        ))}
      </div>

      <div className="dk-inv-bank">
        <span className="dk-inv-bank-ic" aria-hidden="true"><Landmark size={18} /></span>
        <span className="dk-inv-bank-t">
          <span className="muted small">In the bank, all together</span>
          <b className={`num ${fig(data.in_bank)}`}>{money(data.in_bank || 0)}</b>
        </span>
        <span className="muted small dk-inv-bank-n">Both directors' left over added up. Compare it with the bank balance.</span>
        <Button icon={PiggyBank} onClick={() => setEditCap((v) => !v)} aria-expanded={editCap}>Capital</Button>
      </div>

      <Settle data={data} />

      {editCap && <CapitalEdit dirs={dirs} cap={cap} onClose={() => setEditCap(false)} onSaved={() => { setEditCap(false); reload(); }} />}

      {who !== null && <Breakdown slot={who} data={data} onClose={() => setWho(null)} />}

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

function Header() {
  return (
    <div className="dk-inv-head">
      <span className="dk-inv-chip" aria-hidden="true"><HandCoins size={22} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1>Investments</h1>
        <p className="muted">What each of you put into every car, and what you've each made.</p>
      </div>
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

// ---------------------------------------------------------------- settle up

// Each director's split of everything paid out (cars and business expenses, not profit or loss)
// against the capital they put in, and who pays whom to make it fair. Whichever director is short pays the other; past what the other is owed it goes into
// the business, as the bank is short.
function Settle({ data }) {
  const st = data.settle;
  if (!st) return null;
  const dirs = data.directors;
  const cap = data.capital || [];
  return (
    <section className="panel dk-inv-settle" aria-label="Settle up">
      <div className="dk-inv-settle-h">
        <span className="dk-inv-bank-ic" aria-hidden="true"><Scale size={18} /></span>
        <div>
          <h3>Settle up</h3>
          <p className="muted small">Each split of every car's price and the business expenses, against the capital put in. Profit and loss don't count here.</p>
        </div>
      </div>
      <div className="dk-inv-two">
        {dirs.map((name, i) => {
          const short = n(st.short[i]);
          const extra = n(st.extra?.[i]);
          return (
            <div key={i} className="dk-inv-settle-d">
              <b>{name}</b>
              <div className="dk-inv-ln"><span>Their split of what was paid</span><b className="num">{money(st.needed[i])}</b></div>
              <div className="dk-inv-ln"><span>Capital put in</span><b className="num">{money(cap[i]?.total || 0)}</b></div>
              <div className="dk-inv-ln is-tot">
                <span>{short > 0 ? "Short by" : "Put in extra"}</span>
                <b className={`num ${short > 0 ? "is-loss" : extra > 0 ? "is-profit" : ""}`}>{money(short > 0 ? short : extra)}</b>
              </div>
            </div>
          );
        })}
      </div>
      {st.payments.length === 0 ? (
        <p className="dk-inv-settle-ok"><CheckCircle2 size={16} aria-hidden="true" /> All square. Nobody owes anybody.</p>
      ) : st.payments.map((p, k) => (
        <p key={k} className="dk-inv-settle-pay">
          <ArrowRight size={16} aria-hidden="true" />
          <span><b>{dirs[p.from]}</b> pays {p.to === null ? <b>into the business</b> : <b>{dirs[p.to]}</b>}</span>
          <b className="num">{money(p.amount)}</b>
        </p>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------- capital

// The amount each director put in that didn't go through the bank. Bank payments are tagged on
// the Bank page (an Exclude line, then Capital from) and are added on top.
function CapitalEdit({ dirs, cap, onClose, onSaved }) {
  const [vals, setVals] = useState(() => cap.map((c) => n(c.typed).toFixed(2)));
  const [run, busy] = useAction();
  const save = async () => {
    const res = await run(() => api.put("/admin/api/investments/capital", { amounts: vals }), { quiet: true });
    if (res) onSaved();
  };
  return (
    <section className="panel dk-inv-cap" aria-label="Capital">
      <div className="dk-inv-who-h">
        <div>
          <h3>Capital put in</h3>
          <p className="muted small">Type what each of you put in that didn't go through the bank. Bank payments count too: on the Bank page, set the line to Exclude and pick Capital from.</p>
        </div>
        <button type="button" className="dk-inv-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="dk-inv-two">
        {dirs.map((name, i) => (
          <label key={i} className="field">
            <span className="field-label">{name}, not through the bank</span>
            <MoneyInput value={vals[i]} disabled={busy}
              onChange={(v) => setVals((a) => a.map((x, j) => (j === i ? v : x)))} />
            <span className="muted small">Plus {money(cap[i].bank || 0)} from the bank · total {money(n(vals[i]) + n(cap[i].bank))}</span>
          </label>
        ))}
      </div>
      <div className="row">
        <Button variant="primary" busy={busy} onClick={save}>Save capital</Button>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- one director's breakdown

// Everything one director has in, at their share: each car's lines, then the business expenses.
// The totals add up to the figures in their box.
function Breakdown({ slot, data, onClose }) {
  const name = data.directors[slot];
  const shareOf = (a) => (slot ? 1 - n(a) : n(a));
  const cars = data.cars.filter((c) => shareOf(c.share_a) > 0);
  const stock = cars.filter((c) => !c.sold), sold = cars.filter((c) => c.sold);
  const exps = (data.all_expenses || data.expenses).filter((x) => shareOf(x.share_a) > 0);
  const t = data.totals[slot];
  const c = (data.capital || [])[slot] || { typed: "0", total: "0", payments: [] };
  const leftOver = (data.left || [])[slot] || "0";
  return (
    <section className="panel dk-inv-who" id="dk-inv-who" aria-label={`Everything for ${name}`}>
      <div className="dk-inv-who-h">
        <div>
          <h3>Everything for {name}</h3>
          <p className="muted small">Every amount is {name}'s share. The grey figure under it is the full amount.</p>
        </div>
        <button type="button" className="dk-inv-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>

      <div className="dk-inv-sum">
        <div><span>Capital put in</span><b className="num">{money(c.total)}</b></div>
        <div><span>Made so far</span><b className={`num ${fig(t.made)}`}>{money(t.made)}</b></div>
        <div><span>Still in unsold cars</span><b className="num">-{money(t.in_cars)}</b></div>
        <div className="is-made"><span>Left over to give</span><b className="num">{money(leftOver)}</b></div>
      </div>

      <WhoGroup title="Capital" total={c.total} empty="No capital yet. Use the Capital button, or tag bank lines on the Bank page.">
        {(n(c.typed) !== 0 || c.payments.length > 0) && (
          <div className="dk-inv-card">
            {n(c.typed) !== 0 && (
              <div className="dk-inv-ln"><span>Put in, not through the bank<small className="muted">Typed in with the Capital button</small></span><b className="num">{money(c.typed)}</b></div>
            )}
            {c.payments.map((p) => (
              <div key={p.id} className="dk-inv-ln">
                <span>{p.description || "Bank payment"}<small className="muted">{shortDate(p.date)} · {n(p.amount) < 0 ? "taken back" : "from the bank"}</small></span>
                <b className={`num ${n(p.amount) < 0 ? "is-loss" : ""}`}>{money(p.amount)}</b>
              </div>
            ))}
          </div>
        )}
      </WhoGroup>

      <WhoGroup title="Cars in stock" total={t.in_cars} full={sum(stock, (x) => n(x.paid))} empty="No cars in stock with a share for them.">
        {stock.map((c) => <WhoCar key={c.car_id} car={c} share={shareOf(c.share_a)} />)}
      </WhoGroup>
      <WhoGroup title="Sold cars" total={t.profit} totalLabel="profit" full={sum(sold, (x) => n(x.profit))} empty="No sold cars yet.">
        {sold.map((c) => <WhoCar key={c.car_id} car={c} share={shareOf(c.share_a)} />)}
      </WhoGroup>
      <WhoGroup title="Business expenses · all time" total={-n(t.expenses)} full={-sum(exps, (x) => n(x.cost))} empty="No business expenses yet.">
        {exps.length > 0 && (
          <div className="dk-inv-card">
            {exps.map((x) => {
              const sh = shareOf(x.share_a);
              return (
                <div key={x.id} className="dk-inv-ln">
                  <span>{x.description || "Expense"}<small className="muted">{shortDate(x.date)}{x.split_set ? "" : " · not split yet"}</small></span>
                  <Fig share={n(x.cost) * sh} full={n(x.cost)} pctOf={sh} />
                </div>
              );
            })}
          </div>
        )}
      </WhoGroup>
    </section>
  );
}

// Their share in bold, the full amount beneath in grey (with the % when given). A 100% share
// shows just the one figure, since the two would match.
function Fig({ share, full, pctOf, tone = "", minus = false }) {
  const whole = pctOf === undefined ? Math.abs(n(share) - n(full)) < 0.005 : pctOf >= 0.99995;
  return (
    <span className="dk-inv-fig">
      <b className={`num ${tone}`}>{minus ? "-" : ""}{money(share)}</b>
      {!whole && <small className="num">{pctOf !== undefined ? `${pct(pctOf)} of ` : "of "}{minus ? "-" : ""}{money(full)} full</small>}
    </span>
  );
}

const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

function WhoGroup({ title, total, full, totalLabel = "", empty, children }) {
  const has = [].concat(children).some(Boolean);
  return (
    <div className="dk-inv-grp">
      <div className="dk-inv-grp-h">
        <b>{title}</b>
        <span className="dk-inv-fig">
          <span className={`num ${n(total) < 0 ? "is-loss" : ""}`}>{money(total)}{totalLabel ? ` ${totalLabel}` : ""}</span>
          {full !== undefined && Math.abs(n(full) - n(total)) >= 0.005 && <small className="num">of {money(full)} full</small>}
        </span>
      </div>
      {has ? children : <p className="muted small">{empty}</p>}
    </div>
  );
}

function WhoCar({ car, share }) {
  const sold = car.sold, vb = n(car.vat_back);
  return (
    <div className="dk-inv-card">
      <div className="dk-inv-card-h">
        <span className="plate">{car.reg || "No reg"}</span>
        <span className="muted small dk-inv-card-m">{car.make_model}{sold ? ` · sold ${shortDate(car.sale_date)}` : ""}</span>
        <Badge tone={car.split_set ? "blue" : "orange"}>{car.split_set ? pct(share) : "Not split, 50%"}</Badge>
      </div>
      {car.lines.map((l, i) => (
        <div key={i} className="dk-inv-ln">
          <span>{l.label}{l.note && <small className="muted">{/^\d{4}-/.test(l.note) ? shortDate(l.note) : l.note}</small>}</span>
          <Fig share={n(l.paid) * share} full={n(l.paid)} pctOf={share} />
        </div>
      ))}
      {vb > 0 && (
        <div className="dk-inv-ln"><span>VAT back from HMRC</span><Fig share={vb * share} full={vb} pctOf={share} tone="is-profit" minus /></div>
      )}
      {sold ? (
        <>
          <div className="dk-inv-ln is-tot"><span>Their cost</span><Fig share={n(car.cost) * share} full={n(car.cost)} pctOf={share} /></div>
          <div className="dk-inv-ln is-tot"><span>Their profit</span><Fig share={n(car.profit) * share} full={n(car.profit)} pctOf={share} tone={fig(car.profit)} /></div>
        </>
      ) : (
        <div className="dk-inv-ln is-tot"><span>Put in</span><Fig share={n(car.paid) * share} full={n(car.paid)} pctOf={share} /></div>
      )}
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

function InvStyles() {
  return (
    <style>{`
      .dk-inv-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .dk-inv-chip { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; background: #14244F; color: #fff; flex: none; }
      .dk-inv-dirs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
      .dk-inv-dir { position: relative; overflow: hidden; background: #14244F; color: #fff; border-radius: var(--radius, 16px); padding: 22px; display: flex; flex-direction: column; gap: 4px; min-width: 0;
        font: inherit; text-align: left; border: 0; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; }
      .dk-inv-dir:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(20, 36, 79, .25); }
      .dk-inv-dir:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      .dk-inv-dir.is-on { box-shadow: 0 0 0 3px #7FA2F0; }
      .dk-inv-see { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; font-size: 13.5px; font-weight: 500; color: #fff; position: relative; z-index: 1; }
      .dk-inv-see svg { transition: transform .15s; } .dk-inv-dir.is-on .dk-inv-see svg { transform: rotate(180deg); }
      @media (prefers-reduced-motion: reduce) { .dk-inv-dir, .dk-inv-see svg { transition: none; } .dk-inv-dir:hover { transform: none; } }
      .dk-inv-who { display: grid; gap: 18px; }
      .dk-inv-who-h { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
      .dk-inv-who-h h3 { font-size: 18px; font-weight: 500; margin: 0 0 2px; }
      .dk-inv-x { width: 36px; height: 36px; border-radius: 10px; border: 0; background: var(--panel-2); color: var(--ink); display: grid; place-items: center; cursor: pointer; flex: none; }
      .dk-inv-sum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .dk-inv-sum div { background: var(--panel-2); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .dk-inv-sum span { font-size: 12.5px; color: var(--muted); }
      .dk-inv-sum b { font-size: 18px; font-weight: 600; }
      .dk-inv-sum .is-made { background: #14244F; } .dk-inv-sum .is-made span { color: #C9D2E8; } .dk-inv-sum .is-made b { color: #fff; }
      .dk-inv-grp { display: grid; gap: 10px; }
      .dk-inv-grp-h { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 6px; border-bottom: 1.5px solid var(--ink); }
      .dk-inv-grp-h b { font-weight: 600; }
      .dk-inv-grp-h span { font-weight: 600; white-space: nowrap; }
      .dk-inv-grp > .dk-inv-card + .dk-inv-card { margin-top: 0; }
      .dk-inv-card { background: #F7F8FC; border-radius: 12px; padding: 10px 14px; display: grid; }
      .dk-inv-card-h { display: flex; align-items: center; gap: 10px; padding: 4px 0 8px; min-width: 0; }
      .dk-inv-card-m { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dk-inv-ln { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-top: 1px solid rgba(17, 17, 17, .06); font-size: 14px; }
      .dk-inv-ln > span { display: flex; flex-direction: column; min-width: 0; }
      .dk-inv-ln small { font-size: 12px; }
      .dk-inv-ln b { font-weight: 500; white-space: nowrap; }
      .dk-inv-ln.is-tot b, .dk-inv-ln.is-tot span { font-weight: 600; }
      .dk-inv-fig { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
      .dk-inv-fig small { font-size: 11.5px; font-weight: 400 !important; color: #8A93AD; white-space: nowrap; }
      .dk-inv-settle { display: flex; flex-direction: column; gap: 14px; }
      .dk-inv-settle-h { display: flex; gap: 12px; align-items: center; }
      .dk-inv-settle-h h3 { margin: 0; }
      .dk-inv-settle-d { display: flex; flex-direction: column; background: #F6F7FB; border-radius: 12px; padding: 12px 14px; }
      .dk-inv-settle-d > b { margin-bottom: 4px; }
      .dk-inv-settle-pay { display: flex; align-items: center; gap: 10px; margin: 0; padding: 12px 14px; border-radius: 12px; background: #14244F; color: #fff; }
      .dk-inv-settle-pay span { flex: 1; }
      .dk-inv-settle-pay > b { font-size: 18px; }
      .dk-inv-settle-ok { display: flex; align-items: center; gap: 8px; margin: 0; color: #1F7A4D; font-weight: 500; }
      @media (max-width: 760px) { .dk-inv-sum { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .dk-inv-bank { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; background: var(--panel); border-radius: var(--radius, 16px); padding: 14px 18px; }
      .dk-inv-bank-ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: #EEF0F8; color: #14244F; flex: none; }
      .dk-inv-bank-t { display: flex; flex-direction: column; gap: 2px; }
      .dk-inv-bank-t b { font-size: 22px; font-weight: 600; }
      .dk-inv-bank-n { flex: 1; min-width: 180px; }
      .dk-inv-cap { display: grid; gap: 14px; }
      .dk-inv-cap .field { display: grid; gap: 6px; }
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
