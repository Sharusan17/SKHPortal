import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown, ArrowRight, ArrowUp, CheckCircle2, ChevronDown, HandCoins, Landmark, PiggyBank, Plus, Scale,
  SlidersHorizontal, Trash2, UserPlus, Users, X,
} from "lucide-react";
import { Alert, Badge, Button, Empty, MoneyInput, Segmented, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, plural, shortDate } from "../../format.js";
import "../../ace/investments.css";

const n = (v) => Number(v) || 0;
const pct = (f) => `${Math.round(f * 100)}%`;
const fig = (v) => (n(v) < 0 ? "is-loss" : "is-profit");
const initials = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

// A split is { "<director id>": share }, the shares adding up to 1.
const shareOf = (row, id) => n(row.shares?.[String(id)]);
const COLOURS = ["var(--ace-navy)", "#7FA2F0", "#E8A33D", "#3FA27A", "#C2566B", "#8C6CD6", "#4BB3C4", "#A0785A"];
// --inv-N is only set in the ACE look (ace/investments.css); everyone else gets COLOURS.
const colour = (i) => `var(--inv-${i % COLOURS.length}, ${COLOURS[i % COLOURS.length]})`;
const useAce = () => useApp().site?.business === "ace";
// ACE shows gains in green and costs in red on the investor cards.
const sign = (v) => (pence(v) > 0 ? "ace-inv-up" : pence(v) < 0 ? "ace-inv-down" : "");
const firstName = (name) => String(name || "").split(/\s+/)[0];

// An equal split, to four places, the first director taking the odd 0.0001.
function equalSplit(people) {
  if (!people.length) return {};
  const each = Math.floor(10000 / people.length) / 10000;
  const out = Object.fromEntries(people.map((p) => [String(p.id), each]));
  out[String(people[0].id)] = Math.round((1 - each * (people.length - 1)) * 10000) / 10000;
  return out;
}

// The quick splits: equal, all to one director, and 60/40 both ways when there are two.
function presets(people) {
  const list = [[equalSplit(people), people.length === 2 ? "50/50" : "Equal"]];
  if (people.length === 2) {
    const [a, b] = people.map((p) => String(p.id));
    list.push([{ [a]: 0.6, [b]: 0.4 }, "60/40"], [{ [a]: 0.4, [b]: 0.6 }, "40/60"]);
  }
  people.forEach((p) => list.push([{ [String(p.id)]: 1 }, `All ${firstName(p.name)}`]));
  return list;
}

// "50/50 between Ann and Bob": who shares a car or expense with no split saved yet.
function defaultSplitText(data) {
  const names = (data.default_split || []).map((id) => (data.people || []).find((p) => p.id === id)?.name).filter(Boolean);
  if (names.length < 2) return names.length ? `all ${names[0]}'s` : "not split";
  return `50/50 between ${firstName(names[0])} and ${firstName(names[1])}`;
}

const sameSplit = (x, y) => {
  const keys = new Set([...Object.keys(x || {}), ...Object.keys(y || {})]);
  return [...keys].every((k) => Math.abs(n(x?.[k]) - n(y?.[k])) < 0.00005);
};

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
  const [editDirs, setEditDirs] = useState(false);
  const people = data.people || [];
  const cap = data.capital || [];
  const left = data.left || [];
  const [run, busy] = useAction();
  const ace = useAce();
  const ns = data.not_split || {};

  // Show the new split at once, then save; the totals come back with the reload.
  const save = async (kind, id, shares, fixed = {}) => {
    const clean = Object.fromEntries(Object.entries(shares).filter(([, v]) => n(v) > 0).map(([k, v]) => [k, Number(n(v).toFixed(4))]));
    const list = kind === "car" ? "cars" : "expenses";
    const idKey = kind === "car" ? "car_id" : "id";
    const hasFixed = Object.keys(fixed).length > 0;
    // A plain split shows at once; one with fixed amounts waits for the server's sums.
    if (!hasFixed) setData((d) => ({ ...d, [list]: d[list].map((x) => (x[idKey] === id ? { ...x, shares: clean, rest: clean, fixed: {}, split_set: true } : x)) }));
    const url = kind === "car" ? `/admin/api/investments/cars/${id}` : `/admin/api/investments/expenses/${id}`;
    await run(() => api.put(url, hasFixed ? { shares: clean, fixed } : { shares: clean }), { quiet: true });
    reload(); // on a refusal (already shown) this puts the saved split back
  };

  return (
    <div className="stack dk-inv">
      <Header />

      <div className="dk-inv-dirs-bar">
        <span className="muted small">{plural(people.length, "investor")}</span>
        <Button size="sm" icon={Users} onClick={() => setEditDirs((v) => !v)} aria-expanded={editDirs}>Investors</Button>
      </div>

      {editDirs && <DirectorsEdit data={data} onClose={() => setEditDirs(false)} onSaved={() => { setEditDirs(false); setWho(null); reload(); }} />}

      <div className="dk-inv-dirs">
        {data.totals.map((t, i) => (
          <button key={people[i]?.id ?? i} type="button" className={`dk-inv-dir ${i % 2 ? "is-alt" : ""} ${who === i ? "is-on" : ""}`}
            aria-expanded={who === i} aria-controls="dk-inv-who" onClick={() => setWho(who === i ? null : i)}>
            <div className="dk-inv-dir-h">
              <span className="dk-inv-av" style={{ borderColor: i % COLOURS.length === 0 ? undefined : colour(i) }}>{initials(people[i]?.name || "?")}</span>
              <b>{people[i]?.name}</b>
            </div>
            <span className="dk-inv-k">Left over to give</span>
            <strong className="dk-inv-big num">{money(left[i])}</strong>
            <div className="dk-inv-rows">
              <div><span>Capital put in</span><b className="num">{money(cap[i]?.total || 0)}</b></div>
              <div><span>Profit from sold cars</span><b className={`num ${sign(t.profit)}`}>{plus(t.profit)}</b></div>
              <div><span>Share of business expenses</span><b className={`num ${sign(-n(t.expenses))}`}>{less(t.expenses)}</b></div>
              <div><span>Still in unsold cars</span><b className={`num ${sign(-n(t.in_cars))}`}>{less(t.in_cars)}</b></div>
              <div className="is-strong"><span>Made so far</span><b className={`num ${sign(t.made)}`}>{money(t.made)}</b></div>
            </div>
            <span className="dk-inv-see">{who === i ? "Hide" : "See"} everything for {firstName(people[i]?.name)} <ChevronDown size={15} /></span>
          </button>
        ))}
      </div>

      <div className="dk-inv-bank">
        <span className="dk-inv-bank-ic" aria-hidden="true"><Landmark size={18} /></span>
        <span className="dk-inv-bank-t">
          <span className="muted small">In the bank, all together</span>
          <b className={`num ${fig(data.in_bank)}`}>{money(data.in_bank || 0)}</b>
        </span>
        <span className="muted small dk-inv-bank-n">Every investor's left over added up. Compare it with the bank balance.</span>
        <Button icon={PiggyBank} onClick={() => setEditCap((v) => !v)} aria-expanded={editCap}>Capital</Button>
      </div>

      <Settle data={data} />

      {editCap && <CapitalEdit people={people} cap={cap} onClose={() => setEditCap(false)} onSaved={() => { setEditCap(false); reload(); }} />}

      {who !== null && <Breakdown slot={who} data={data} onClose={() => setWho(null)} />}

      {(ns.cars > 0 || ns.expenses > 0) && (
        <Alert tone="info" title="Not split yet">
          {[ns.cars ? plural(ns.cars, "car") : "", ns.expenses ? plural(ns.expenses, "business expense") : ""].filter(Boolean).join(" and ")} {ns.cars + ns.expenses === 1 ? "is" : "are"} counted as {defaultSplitText(data)} until you pick a split.
        </Alert>
      )}

      {/* ACE shows both lists, one under the other. */}
      {!ace && (
        <Segmented ariaLabel="Show" value={tab} onChange={setTab}
          options={[{ value: "cars", label: `Cars (${data.cars.length})` }, { value: "expenses", label: "Business expenses" }]} />
      )}

      {(ace || tab === "cars") && (
        <Cars cars={data.cars} people={people} busy={busy} onSplit={(id, s, f) => save("car", id, s, f)} />
      )}
      {(ace || tab === "expenses") && (
        <Expenses rows={data.expenses} label={data.period} people={people} busy={busy} onSplit={(id, s) => save("expense", id, s)} />
      )}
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

// Below this share a name doesn't fit inside the bar, so the line of text under it stays.
const NAME_FITS = 0.25;
const allFit = (row, people) => people.every((p) => { const v = shareOf(row, p.id); return !(v > 0) || v >= NAME_FITS; });

function SplitBar({ row, people, names = false }) {
  const parts = people.map((p, i) => ({ p, i, v: shareOf(row, p.id) })).filter((x) => x.v > 0);
  return (
    <div className="dk-inv-bar" role="img" aria-label={parts.map((x) => `${x.p.name} ${pct(x.v)}`).join(", ")}>
      {parts.map((x) => (
        <i key={x.p.id} className={`is-c${x.i % COLOURS.length}`} style={{ width: `${x.v * 100}%`, background: colour(x.i) }}>
          {names && x.v >= NAME_FITS && <span title={x.p.name}><em>{firstName(x.p.name)}</em> {pct(x.v)}</span>}
        </i>
      ))}
    </div>
  );
}

// "Ann 50% · Bob 25% · Cat 25%", only the directors with a share.
function SplitText({ row, people }) {
  return people.map((p, i) => ({ p, i, v: shareOf(row, p.id) })).filter((x) => x.v > 0)
    .map((x) => `${firstName(x.p.name)} ${pct(x.v)}`).join(" · ");
}

function Presets({ current, people, busy, onPick, onCustom, customOn }) {
  return (
    <div className="dk-inv-presets">
      {presets(people).map(([v, l]) => (
        <button key={l} type="button" disabled={busy} className={current && sameSplit(current, v) ? "is-on" : ""}
          onClick={() => onPick(v)}>{l}</button>
      ))}
      {onCustom && (
        <button type="button" disabled={busy} className={customOn ? "is-on" : ""} aria-expanded={!!customOn} onClick={onCustom}>Custom</button>
      )}
    </div>
  );
}

// Each director's share as a % (and, with a base amount, as £ of it). Saves once it adds up to 100%.
// With allowFixed (cars), a director can instead put in a fixed £ towards everything paid on the
// car; the % then splits whatever is left between the others.
function SplitEditor({ row, people, base = 0, baseLabel = "", busy, onSave, onCancel, allowFixed = false }) {
  const hasFixed = Object.keys(row.fixed || {}).length > 0;
  const startPct = (id) => (hasFixed ? n(row.rest?.[id]) : shareOf(row, id)) * 100;
  const [mode, setMode] = useState(() => Object.fromEntries(people.map((p) => [String(p.id), row.fixed?.[String(p.id)] ? "fixed" : "pct"])));
  const [vals, setVals] = useState(() => Object.fromEntries(people.map((p) => [String(p.id), startPct(String(p.id)).toFixed(2)])));
  const [amts, setAmts] = useState(() => Object.fromEntries(people.map((p) => [String(p.id), n(row.fixed?.[String(p.id)]).toFixed(2)])));
  const pctIds = people.map((p) => String(p.id)).filter((id) => mode[id] !== "fixed");
  const fixedIds = people.map((p) => String(p.id)).filter((id) => mode[id] === "fixed");
  const fixedSum = fixedIds.reduce((s, id) => s + n(amts[id]), 0);
  const restBase = Math.max(0, base - fixedSum);
  const total = pctIds.reduce((s, id) => s + n(vals[id]), 0);
  const anyPct = pctIds.some((id) => n(vals[id]) > 0);
  const ok = pctIds.every((id) => n(vals[id]) >= 0)
    && (anyPct ? Math.abs(total - 100) < 0.05 : fixedSum > 0);
  const setPct = (id, v) => setVals((x) => ({ ...x, [id]: v }));
  const setAmt = (id, v) => restBase > 0 && setPct(id, String(Math.round((n(v) / restBase) * 1e6) / 1e4));
  const rest = (id) => setPct(id, Math.max(0, 100 - pctIds.reduce((s, k) => (k === id ? s : s + n(vals[k])), 0)).toFixed(2));
  const evenRest = () => {
    if (!pctIds.length) return;
    const each = Math.floor(10000 / pctIds.length) / 100;
    setVals((x) => ({ ...x, ...Object.fromEntries(pctIds.map((id, k) => [id, (k ? each : 100 - each * (pctIds.length - 1)).toFixed(2)])) }));
  };
  const save = () => onSave(
    Object.fromEntries(pctIds.filter((id) => n(vals[id]) > 0).map((id) => [id, n(vals[id]) / 100])),
    Object.fromEntries(fixedIds.filter((id) => n(amts[id]) > 0).map((id) => [id, n(amts[id]).toFixed(2)])),
  );
  return (
    <div className="dk-inv-edit">
      {people.map((p, i) => {
        const id = String(p.id);
        const fixed = mode[id] === "fixed";
        return (
          <div key={id} className={`dk-inv-edit-row ${allowFixed ? "has-mode" : ""}`}>
            <span className="dk-inv-dot" style={{ background: colour(i) }} aria-hidden="true" />
            <b>{p.name}</b>
            {allowFixed && (
              <span className="dk-inv-mode" role="group" aria-label={`How ${p.name} is split`}>
                <button type="button" className={fixed ? "" : "is-on"} aria-pressed={!fixed} disabled={busy}
                  onClick={() => setMode((m) => ({ ...m, [id]: "pct" }))}>%</button>
                <button type="button" className={fixed ? "is-on" : ""} aria-pressed={fixed} disabled={busy}
                  onClick={() => setMode((m) => ({ ...m, [id]: "fixed" }))}>£ fixed</button>
              </span>
            )}
            {fixed ? (
              <>
                <span className="dk-inv-fixed-in">
                  <MoneyInput value={amts[id]} disabled={busy} aria-label={`${p.name} put in, fixed`}
                    onChange={(v) => setAmts((x) => ({ ...x, [id]: v }))} />
                </span>
                <span className="muted small">{base > 0 ? `${pct(n(amts[id]) / base)} of ${money(base)}` : "fixed"}</span>
              </>
            ) : (
              <>
                <label className="dk-inv-pct">
                  <input className="input" type="number" min="0" max="100" step="0.01" inputMode="decimal"
                    aria-label={`${p.name}'s share in %`} value={vals[id]} disabled={busy} onChange={(e) => setPct(id, e.target.value)} />
                  <span>%</span>
                </label>
                {restBase > 0 ? (
                  <MoneyInput value={((n(vals[id]) / 100) * restBase).toFixed(2)} disabled={busy}
                    aria-label={`${p.name}'s amount of ${fixedIds.length ? "the rest" : baseLabel}`} onChange={(v) => setAmt(id, v)} />
                ) : <span />}
                <button type="button" className="dk-inv-rest" disabled={busy} onClick={() => rest(id)} title="Give them whatever is left to make 100%">The rest</button>
              </>
            )}
          </div>
        );
      })}
      <div className="dk-inv-edit-f">
        <span className={`small ${ok ? "muted" : "is-loss"}`}>
          {fixedIds.length > 0 && <>{money(fixedSum)} fixed{base > 0 ? `, ${money(restBase)} left to split` : ""} · </>}
          {anyPct || !fixedIds.length ? <>% adds up to {total.toFixed(2).replace(/\.00$/, "")}%{ok ? "" : ", needs to be 100%"}</> : "nobody else shares the rest"}
          {base > 0 && !fixedIds.length ? ` · ${baseLabel} ${money(base)}` : ""}
          {base > 0 && fixedSum > base ? " · fixed is more than was paid" : ""}
        </span>
        <span className="row">
          {pctIds.length > 1 && <Button size="sm" disabled={busy} onClick={evenRest}>Split the rest equally</Button>}
          <Button size="sm" variant="primary" disabled={!ok} busy={busy} onClick={save}>Save split</Button>
          {onCancel && <Button size="sm" disabled={busy} onClick={onCancel}>Cancel</Button>}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- directors

// Add, rename, reorder or remove directors. Removing only works once nothing is split to them.
function DirectorsEdit({ data, onClose, onSaved }) {
  const [rows, setRows] = useState(() => (data.people || []).map((p) => ({ ...p })));
  const [run, busy] = useAction();
  const suggest = (data.suggestions || []).filter((s) => !rows.some((r) => r.name.trim().toLowerCase() === s.toLowerCase()));
  const set = (k, patch) => setRows((r) => r.map((x, j) => (j === k ? { ...x, ...patch } : x)));
  const move = (k, d) => setRows((r) => {
    const out = [...r]; const j = k + d;
    if (j < 0 || j >= out.length) return r;
    [out[k], out[j]] = [out[j], out[k]];
    return out;
  });
  const save = async () => {
    const body = { directors: rows.map((r) => (r.id === undefined ? { name: r.name } : { id: r.id, name: r.name })) };
    const res = await run(() => api.put("/admin/api/investments/directors", body), { quiet: true });
    if (res) onSaved();
  };
  return (
    <section className="panel dk-inv-cap" aria-label="Investors">
      <div className="dk-inv-who-h">
        <div>
          <h3>Investors</h3>
          <p className="muted small">Everyone who puts money in. A new investor starts at 0% everywhere: on every split you've saved, and on cars and expenses not split yet, which count as {defaultSplitText(data)}.</p>
        </div>
        <button type="button" className="dk-inv-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="dk-inv-dlist">
        {rows.map((r, k) => (
          <div key={r.id ?? `new-${k}`} className="dk-inv-drow">
            <span className="dk-inv-dot" style={{ background: colour(k) }} aria-hidden="true" />
            <input className="input" value={r.name} maxLength={60} disabled={busy} aria-label={`Investor ${k + 1} name`}
              placeholder="Name" onChange={(e) => set(k, { name: e.target.value })} />
            <button type="button" className="dk-inv-x" disabled={busy || k === 0} onClick={() => move(k, -1)} aria-label="Move up"><ArrowUp size={16} /></button>
            <button type="button" className="dk-inv-x" disabled={busy || k === rows.length - 1} onClick={() => move(k, 1)} aria-label="Move down"><ArrowDown size={16} /></button>
            <button type="button" className="dk-inv-x" disabled={busy || rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== k))}
              aria-label={`Remove ${r.name || "investor"}`}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <Button size="sm" icon={UserPlus} disabled={busy} onClick={() => setRows((r) => [...r, { name: "" }])}>Add investor</Button>
        {suggest.map((s) => (
          <Button key={s} size="sm" variant="ghost" icon={Plus} disabled={busy} onClick={() => setRows((r) => [...r, { name: s }])}>
            {s} <span className="muted small">from Business</span>
          </Button>
        ))}
      </div>
      <div className="row">
        <Button variant="primary" busy={busy} disabled={rows.some((r) => !r.name.trim())} onClick={save}>Save investors</Button>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
      </div>
    </section>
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
      <div className="dk-inv-many">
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
function CapitalEdit({ people, cap, onClose, onSaved }) {
  const [vals, setVals] = useState(() => people.map((_, i) => n(cap[i]?.typed).toFixed(2)));
  const [run, busy] = useAction();
  const save = async () => {
    const amounts = Object.fromEntries(people.map((p, i) => [String(p.id), vals[i]]));
    const res = await run(() => api.put("/admin/api/investments/capital", { amounts }), { quiet: true });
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
      <div className="dk-inv-many">
        {people.map((p, i) => (
          <label key={p.id} className="field">
            <span className="field-label">{p.name}, not through the bank</span>
            <MoneyInput value={vals[i]} disabled={busy}
              onChange={(v) => setVals((a) => a.map((x, j) => (j === i ? v : x)))} />
            <span className="muted small">Plus {money(cap[i]?.bank || 0)} from the bank · total {money(n(vals[i]) + n(cap[i]?.bank))}</span>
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
  const pid = (data.people || [])[slot]?.id;
  const mine = (row) => shareOf(row, pid);
  const cars = data.cars.filter((c) => mine(c) > 0);
  const stock = cars.filter((c) => !c.sold), sold = cars.filter((c) => c.sold);
  const exps = (data.all_expenses || data.expenses).filter((x) => mine(x) > 0);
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
        <div><span>Still in unsold cars</span><b className="num">{less(t.in_cars)}</b></div>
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
        {stock.map((c) => <WhoCar key={c.car_id} car={c} share={mine(c)} />)}
      </WhoGroup>
      <WhoGroup title="Sold cars" total={t.profit} totalLabel="profit" full={sum(sold, (x) => n(x.profit))} empty="No sold cars yet.">
        {sold.map((c) => <WhoCar key={c.car_id} car={c} share={mine(c)} />)}
      </WhoGroup>
      <WhoGroup title="Business expenses · all time" total={-n(t.expenses) || 0} full={-sum(exps, (x) => n(x.cost)) || 0} empty="No business expenses yet.">
        {exps.length > 0 && (
          <div className="dk-inv-card">
            {exps.map((x) => {
              const sh = mine(x);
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
      <b className={`num ${tone}`}>{minus ? less(share) : money(share)}</b>
      {!whole && <small className="num">{pctOf !== undefined ? `${pct(pctOf)} of ` : "of "}{minus ? less(full) : money(full)} full</small>}
    </span>
  );
}

// Money with its sign: "+£5.00" for a gain, "-£5.00" for a cost, and plain "£0.00" for nothing.
const pence = (v) => Math.round(n(v) * 100) / 100;
const plus = (v) => `${pence(v) > 0 ? "+" : ""}${money(pence(v) || 0)}`;
const less = (v) => money(-pence(v) || 0);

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
        <Badge tone={car.split_set ? "blue" : "orange"}>{car.split_set ? pct(share) : `Not split, ${pct(share)}`}</Badge>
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

function Cars({ cars, people, busy, onSplit }) {
  const ace = useAce();
  const [show, setShow] = useState("stock");
  const [open, setOpen] = useState(null);
  const shown = useMemo(() => cars.filter((c) => show === "all" || (show === "sold" ? c.sold : !c.sold)), [cars, show]);
  return (
    <section className="panel">
      {ace && <h3 className="ace-inv-h">Cars ({cars.length})</h3>}
      <div className="dk-inv-ph">
        <span className="muted small">Click a car to see everything on it and change the split.</span>
        <Segmented ariaLabel="Which cars" value={show} onChange={setShow}
          options={[{ value: "stock", label: "In stock" }, { value: "sold", label: "Sold" }, { value: "all", label: "All" }]} />
      </div>
      {shown.length ? shown.map((c) => {
        const isOpen = open === c.car_id;
        const toggle = () => setOpen(isOpen ? null : c.car_id);
        return (
          <div key={c.car_id} className={`dk-inv-car ${isOpen ? "is-open" : ""}`}>
            <button type="button" className="dk-inv-car-row" aria-expanded={isOpen} onClick={toggle}>
              <span className="dk-inv-car-name">
                <span className="plate">{c.reg || "No reg"}</span>
                <span className="muted small">{c.make_model}{c.sold ? ` · sold ${shortDate(c.sale_date)}` : ""}</span>
              </span>
              <span className="dk-inv-car-split">
                {(!ace || c.split_set) && <SplitBar row={c} people={people} names={ace} />}
                {!(ace && c.split_set && allFit(c, people)) && (
                  <span className="small">{c.split_set ? <SplitText row={c} people={people} /> : <Badge tone="orange">Not split</Badge>}</span>
                )}
              </span>
              <span className="dk-inv-car-fig">
                <span className="muted small">{c.sold ? "Profit" : "Put in"}</span>
                <b className={`num ${c.sold ? fig(c.profit) : ""}`}>{money(c.sold ? c.profit : c.paid)}</b>
              </span>
              <ChevronDown size={18} className="dk-inv-chev" />
            </button>
            {ace && (
              <Button size="sm" className="ace-inv-change" icon={SlidersHorizontal} aria-expanded={isOpen}
                aria-label={`Change split, ${c.reg || c.make_model || "car"}`} onClick={toggle}>Change split</Button>
            )}
            {isOpen && <CarDetail car={c} people={people} busy={busy} onSplit={(s, f) => onSplit(c.car_id, s, f)} />}
          </div>
        );
      }) : <Empty title={show === "sold" ? "No sold cars yet" : "No cars in stock"} />}
    </section>
  );
}

function CarDetail({ car, people, busy, onSplit }) {
  const fixedIds = Object.keys(car.fixed || {});
  const [custom, setCustom] = useState(false);
  // Columns for the directors with a share (everyone while the car isn't split yet).
  const cols = people.map((p, i) => ({ p, i, v: shareOf(car, p.id) })).filter((x) => x.v > 0);
  const Row = ({ label, note, amount, cls = "", tone = "" }) => (
    <tr className={cls}>
      <td>{label}{note && <div className="muted small">{note}</div>}</td>
      <td className={`r num ${tone}`}>{money(amount)}</td>
      {cols.map((x) => <td key={x.p.id} className={`r num ${tone}`}>{money(amount * x.v)}</td>)}
    </tr>
  );
  const p = n(car.profit), cost = n(car.cost);
  return (
    <div className="dk-inv-detail">
      <div className="dk-inv-split">
        <Presets current={car.split_set && !fixedIds.length ? car.shares : null} people={people} busy={busy}
          onPick={(v) => { setCustom(false); onSplit(v); }} onCustom={() => setCustom((x) => !x)} customOn={custom || fixedIds.length > 0} />
        {fixedIds.length > 0 && !custom && (
          <p className="small dk-inv-fixed-note">
            {fixedIds.map((id) => `${firstName(people.find((p) => String(p.id) === id)?.name)} put in ${money(car.fixed[id])} fixed`).join(" · ")}
            {Object.keys(car.rest || {}).length > 0 && <> · the rest {people.filter((p) => n(car.rest[String(p.id)]) > 0).map((p) => `${firstName(p.name)} ${pct(n(car.rest[String(p.id)]))}`).join(" / ")}</>}
          </p>
        )}
        {custom && (
          <SplitEditor key={JSON.stringify([car.shares, car.fixed])} row={car} people={people} base={n(car.paid)} baseLabel="everything paid"
            allowFixed busy={busy} onSave={(v, f) => { setCustom(false); onSplit(v, f); }} onCancel={() => setCustom(false)} />
        )}
      </div>
      <div className="dk-inv-tw">
        <table className="dk-inv-lines">
          <thead><tr><th>Everything on this car</th><th className="r">Amount</th>{cols.map((x) => <th key={x.p.id} className="r">{firstName(x.p.name)} {pct(x.v)}</th>)}</tr></thead>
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
              <tr className="is-sub"><td colSpan={2 + cols.length} className="muted small">Sale, VAT on the sale and profit show here once it sells.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- business expenses

function Expenses({ rows, label, people, busy, onSplit }) {
  const ace = useAce();
  const [custom, setCustom] = useState(null); // the expense whose custom split is open
  const total = rows.reduce((s, x) => s + n(x.cost), 0);
  return (
    <section className="panel">
      {ace && <h3 className="ace-inv-h">Business expenses</h3>}
      <div className="dk-inv-ph">
        <span className="muted small">Expenses not linked to a car · {label} · {money(total)} after VAT back. Change the period at the top.</span>
      </div>
      {rows.length ? rows.map((x) => {
        const cost = n(x.cost);
        return (
          <div key={x.id} className="dk-inv-exp">
            <div className="dk-inv-exp-m">
              <b>{x.description || "Expense"}</b>
              <span className="muted small">
                {shortDate(x.date)} · paid {money(x.paid)}{n(x.vat_back) ? `, ${money(x.vat_back)} VAT back` : ""}
              </span>
              <span className="small">
                {x.split_set
                  ? people.map((p) => ({ p, v: shareOf(x, p.id) })).filter((y) => y.v > 0)
                    .map((y) => `${firstName(y.p.name)} ${money(cost * y.v)}`).join(" · ")
                  : <Badge tone="orange">Not split</Badge>}
              </span>
            </div>
            <b className="num dk-inv-exp-amt">{money(cost)}</b>
            <Presets current={x.split_set ? x.shares : null} people={people} busy={busy}
              onPick={(v) => { setCustom(null); onSplit(x.id, v); }}
              onCustom={() => setCustom(custom === x.id ? null : x.id)} customOn={custom === x.id} />
            {custom === x.id && (
              <div style={{ gridColumn: "1 / -1" }}>
                <SplitEditor row={x} people={people} base={cost} baseLabel="the cost" busy={busy}
                  onSave={(v) => { setCustom(null); onSplit(x.id, v); }} onCancel={() => setCustom(null)} />
              </div>
            )}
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
      .dk-inv-chip { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; background: var(--ace-navy); color: #fff; flex: none; }
      .dk-inv-dirs { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
      .dk-inv-dirs-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: -6px; }
      .dk-inv-many { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
      .dk-inv-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
      .dk-inv-dlist { display: grid; gap: 8px; }
      .dk-inv-drow { display: flex; align-items: center; gap: 8px; }
      .dk-inv-drow .input { flex: 1; min-width: 0; }
      .dk-inv-x:disabled { opacity: .4; cursor: default; }
      .dk-inv-edit { display: grid; gap: 8px; background: var(--w-card, #fff); border-radius: 12px; padding: 12px 14px; border: 1px solid var(--line, #EAEAEA); }
      .dk-inv-edit-row { display: grid; grid-template-columns: 10px minmax(0, 1fr) 110px minmax(0, 150px) auto; gap: 10px; align-items: center; }
      .dk-inv-edit-row > b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dk-inv-pct { display: flex; align-items: center; gap: 4px; }
      .dk-inv-edit-row.has-mode { grid-template-columns: 10px minmax(0, 1fr) auto 110px minmax(0, 150px) auto; }
      .dk-inv-fixed-in { grid-column: span 2; min-width: 0; }
      .dk-inv-mode { display: inline-flex; border: 1px solid var(--line, #E2E2E2); border-radius: 999px; overflow: hidden; }
      .dk-inv-mode button { font: inherit; font-size: 12.5px; padding: 4px 10px; border: 0; background: var(--w-card, #fff); color: var(--ink); cursor: pointer; white-space: nowrap; }
      .dk-inv-mode button.is-on { background: var(--ace-navy); color: #fff; }
      .dk-inv-fixed-note { margin: 0; padding: 8px 12px; border-radius: 10px; background: var(--w-soft, #EEF0F8); color: var(--hl, var(--ace-navy)); }
      .dk-inv-pct .input { text-align: right; }
      .dk-inv-rest { font: inherit; font-size: 12.5px; border: 0; background: none; color: var(--hl, var(--ace-navy)); cursor: pointer; text-decoration: underline; padding: 0; }
      .dk-inv-rest:disabled { opacity: .5; cursor: default; }
      .dk-inv-edit-f { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 6px; border-top: 1px solid var(--line, #F0F0F0); }
      .dk-inv-dir { position: relative; overflow: hidden; background: var(--ace-navy); color: #fff; border-radius: var(--radius, 16px); padding: 22px; display: flex; flex-direction: column; gap: 4px; min-width: 0;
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
      .dk-inv-sum .is-made { background: var(--ace-navy); } .dk-inv-sum .is-made span { color: var(--on-dark, #C9D2E8); } .dk-inv-sum .is-made b { color: #fff; }
      .dk-inv-grp { display: grid; gap: 10px; }
      .dk-inv-grp-h { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 6px; border-bottom: 1.5px solid var(--ink); }
      .dk-inv-grp-h b { font-weight: 600; }
      .dk-inv-grp-h span { font-weight: 600; white-space: nowrap; }
      .dk-inv-grp > .dk-inv-card + .dk-inv-card { margin-top: 0; }
      .dk-inv-card { background: var(--w-soft, #F7F8FC); border-radius: 12px; padding: 10px 14px; display: grid; }
      .dk-inv-card-h { display: flex; align-items: center; gap: 10px; padding: 4px 0 8px; min-width: 0; }
      .dk-inv-card-m { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dk-inv-ln { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-top: 1px solid var(--w-line, rgba(17, 17, 17, .06)); font-size: 14px; }
      .dk-inv-ln > span { display: flex; flex-direction: column; min-width: 0; }
      .dk-inv-ln small { font-size: 12px; }
      .dk-inv-ln b { font-weight: 500; white-space: nowrap; }
      .dk-inv-ln.is-tot b, .dk-inv-ln.is-tot span { font-weight: 600; }
      .dk-inv-fig { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
      .dk-inv-fig small { font-size: 11.5px; font-weight: 400 !important; color: var(--muted-2, #8A93AD); white-space: nowrap; }
      .dk-inv-settle { display: flex; flex-direction: column; gap: 14px; }
      .dk-inv-settle-h { display: flex; gap: 12px; align-items: center; }
      .dk-inv-settle-h h3 { margin: 0; }
      .dk-inv-settle-d { display: flex; flex-direction: column; background: var(--w-soft, #F6F7FB); border-radius: 12px; padding: 12px 14px; }
      .dk-inv-settle-d > b { margin-bottom: 4px; }
      .dk-inv-settle-pay { display: flex; align-items: center; gap: 10px; margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--ace-navy); color: #fff; }
      .dk-inv-settle-pay span { flex: 1; }
      .dk-inv-settle-pay > b { font-size: 18px; }
      .dk-inv-settle-ok { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--good, #1F7A4D); font-weight: 500; }
      @media (max-width: 760px) { .dk-inv-sum { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .dk-inv-bank { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; background: var(--panel); border-radius: var(--radius, 16px); padding: 14px 18px; }
      .dk-inv-bank-ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--w-soft, #EEF0F8); color: var(--hl, var(--ace-navy)); flex: none; }
      .dk-inv-bank-t { display: flex; flex-direction: column; gap: 2px; }
      .dk-inv-bank-t b { font-size: 22px; font-weight: 600; }
      .dk-inv-bank-n { flex: 1; min-width: 180px; }
      .dk-inv-cap { display: grid; gap: 14px; }
      .dk-inv-cap .field { display: grid; gap: 6px; }
      .dk-inv-dir.is-alt { background: var(--dark-2); }
      .dk-inv-dir::after { content: ""; position: absolute; right: -60px; top: -80px; width: 220px; height: 220px; border-radius: 50%; background: rgba(255,255,255,.06); pointer-events: none; }
      .dk-inv-dir-h { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; }
      .dk-inv-dir-h b { font-weight: 500; font-size: 16px; }
      .dk-inv-av { width: 40px; height: 40px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.7); display: grid; place-items: center; font-weight: 600; font-size: 14px; flex: none; }
      .dk-inv-k { font-size: 13px; color: var(--on-dark, #C9D2E8); }
      .dk-inv-big { font-size: clamp(28px, 3vw, 36px); font-weight: 600; line-height: 1.15; }
      .dk-inv-rows { display: grid; gap: 6px; margin-top: 10px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.16); position: relative; z-index: 1; }
      .dk-inv-rows div { display: flex; justify-content: space-between; gap: 12px; font-size: 13.5px; }
      .dk-inv-rows span { color: var(--on-dark, #C9D2E8); }
      .dk-inv-rows .is-strong { margin-top: 4px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.09); }
      .dk-inv-rows .is-strong span { color: #fff; }
      .dk-inv-ph { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding-bottom: 10px; }
      .dk-inv .plate { display: inline-block; background: #FFD23F; color: #111; font-weight: 600; letter-spacing: .03em; border-radius: 6px; padding: 1px 8px; font-size: 12.5px; white-space: nowrap; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
      .dk-inv-car { border-top: 1px solid var(--line, #EAEAEA); }
      .dk-inv-car.is-open { background: var(--w-soft, #F7F8FC); border-radius: 12px; }
      .dk-inv-car-row { width: 100%; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto 20px; gap: 16px; align-items: center; padding: 14px 10px; background: none; border: 0; font: inherit; color: var(--ink); text-align: left; cursor: pointer; border-radius: 12px; }
      .dk-inv-car-row:hover { background: var(--panel-2); }
      .dk-inv-car-name { display: flex; flex-direction: column; gap: 4px; min-width: 0; align-items: flex-start; }
      .dk-inv-car-split { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .dk-inv-car-fig { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; white-space: nowrap; }
      .dk-inv-car-fig b { font-size: 16px; }
      .dk-inv-chev { color: var(--muted); transition: transform .15s; }
      .is-open .dk-inv-chev { transform: rotate(180deg); }
      .dk-inv-bar { display: flex; gap: 2px; height: 8px; border-radius: 999px; overflow: hidden; background: var(--panel-2); }
      .dk-inv-bar i { display: block; height: 100%; }
      .dk-inv-detail { padding: 4px 10px 16px; display: grid; gap: 14px; }
      .dk-inv-split { display: grid; gap: 10px; }
      .dk-inv-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .dk-inv-presets { display: flex; gap: 6px; flex-wrap: wrap; }
      .dk-inv-presets button { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line, #E2E2E2); background: var(--w-card, #fff); color: var(--ink); cursor: pointer; }
      .dk-inv-presets button:hover { border-color: var(--ace-navy); }
      .dk-inv-presets button.is-on { background: var(--ace-navy); border-color: var(--ace-navy); color: #fff; }
      .dk-inv-presets button:disabled { opacity: .6; cursor: default; }
      .dk-inv-tw { overflow-x: auto; }
      .dk-inv-lines { width: 100%; border-collapse: collapse; font-size: 14px; background: var(--w-card, #fff); border-radius: 12px; }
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
        .dk-inv-edit-row, .dk-inv-edit-row.has-mode { grid-template-columns: 10px minmax(0, 1fr) 96px; }
        .dk-inv-mode { grid-column: 2 / 4; justify-self: start; }
        .dk-inv-edit-row .money-input, .dk-inv-edit-row > :nth-child(4) { grid-column: 2 / 4; }
        .dk-inv-rest { grid-column: 2 / 4; justify-self: start; }
      }
    `}</style>
  );
}
