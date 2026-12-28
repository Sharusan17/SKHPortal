import { useEffect, useRef, useState } from "react";
import { Calculator, Car, Check, Loader2, Plus, Trash2, X } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Button, Empty, Field, MoneyInput, Segmented, useLoad, useToast,
} from "../../components/ui.jsx";
import { money, plural } from "../../format.js";
import { navigate } from "../../router.js";
import { useApp } from "../../context.js";
import { BuyingCheck } from "../../components/VehicleData.jsx";
import "../../ace/buy.css";

const COST_FIELDS = [
  ["fees", "Auction or buyer fee"],
  ["transport", "Transport"],
  ["prep", "Prep and repairs"],
  ["valet", "Valet"],
  ["mot", "MOT and service"],
  ["warranty", "Warranty"],
  ["advert", "Advertising"],
];

const TABS = [
  { value: "active", label: "Active", match: (s) => s === "watching" || s === "offered" },
  { value: "bought", label: "Bought", match: (s) => s === "bought" },
  { value: "dropped", label: "Dropped", match: (s) => s === "dropped" },
];

const STATUS_LABEL = { watching: "Watching", offered: "Offered", bought: "Bought", dropped: "Dropped" };
const SCHEME_OPTIONS = [{ value: "Margin", label: "Margin" }, { value: "Standard", label: "Standard" }];
const TARGET_KEY = "dk-buy-target";
const HANDOFF_KEY = "dk-new-car";
const DEFAULT_TARGET = 1000;

// Money strings ("1234.50", "£1,234") to a number; blank counts as 0.
const num = (v) => {
  const n = Number(String(v ?? "").replace(/[£,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

// Profit maths, as agreed in the dealer contract.
function figures(item, target) {
  const costs = COST_FIELDS.reduce((t, [k]) => t + num(item[k]), 0);
  const sale = num(item.sale);
  const buy = num(item.buy);
  const margin = sale - buy;
  const vat = item.scheme === "Standard" ? margin / 6 : Math.max(0, margin) / 6;
  const profit = sale - buy - costs - vat;
  const maxBuy = Math.max(0, sale - (target + costs) * 6 / 5);
  const itemsCount = COST_FIELDS.filter(([k]) => num(item[k]) !== 0).length;
  return { sale, buy, costs, vat, profit, maxBuy, itemsCount, pct: sale > 0 ? (profit / sale) * 100 : 0 };
}

const toneColor = (p) => (p >= 1000 ? "var(--good, #15803D)" : p >= 400 ? "var(--warn, #C2410C)" : "var(--red)");

function readTarget() {
  try {
    const raw = localStorage.getItem(TARGET_KEY);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : DEFAULT_TARGET;
  } catch {
    return DEFAULT_TARGET;
  }
}

function writeTarget(n) {
  try {
    localStorage.setItem(TARGET_KEY, String(n));
  } catch {
    // Private windows can block storage; the target still works for this visit.
  }
}

function Gauge({ profit }) {
  const f = Math.max(0, Math.min(1, profit / 2000));
  const a = Math.PI * (1 - f);
  const x = 36 + 28 * Math.cos(a);
  const y = 36 - 28 * Math.sin(a);
  const color = toneColor(profit);
  return (
    <div className="dk-buy-gauge">
      <svg viewBox="0 0 72 42" aria-hidden="true">
        <path d="M8 36 A28 28 0 0 1 64 36" fill="none" stroke="var(--gray-soft)" strokeWidth="7" strokeLinecap="round" />
        {f > 0 && (
          <path d={`M8 36 A28 28 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={color}
            strokeWidth="7" strokeLinecap="round" />
        )}
      </svg>
      <b style={{ color }}>{money(profit)}</b>
    </div>
  );
}

// ACE: a big half-circle with the profit inside it.
function AceGauge({ profit, pct }) {
  const f = Math.max(0, Math.min(1, profit / 2000));
  const a = Math.PI * (1 - f);
  const x = 50 + 42 * Math.cos(a);
  const y = 52 - 42 * Math.sin(a);
  const color = profit >= 0 ? "var(--good)" : "var(--bad)";
  return (
    <div className="ace-buy-gauge">
      <svg viewBox="0 0 100 56" aria-hidden="true">
        <path d="M8 52 A42 42 0 0 1 92 52" fill="none" stroke="var(--track)" strokeWidth="9" strokeLinecap="round" />
        {f > 0 && (
          <path d={`M8 52 A42 42 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={color}
            strokeWidth="9" strokeLinecap="round" />
        )}
      </svg>
      <b style={{ color }}>{money(profit)}</b>
      <span className="ace-buy-hint">Profit, {pct.toFixed(1)}% of the sale price</span>
    </div>
  );
}

export default function BuyPage() {
  const load = useLoad(() => api.get("/admin/api/dealer/buy"), []);
  const toast = useToast();
  const { site } = useApp();
  const ace = site?.business === "ace";

  const [items, setItems] = useState(null);
  const [tab, setTab] = useState("active");
  const [selId, setSelId] = useState(null);
  const [target, setTargetState] = useState(readTarget);
  const [save, setSave] = useState("idle"); // idle | saving | saved | error
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const titleRef = useRef(null);

  // Edits waiting to be sent, by item id, and the debounce timer.
  const pending = useRef({});
  const timer = useRef(null);

  useEffect(() => {
    if (load.data && !Object.keys(pending.current).length) setItems(load.data.items || []); // never over an edit still being sent
  }, [load.data]);

  // Saved shows for two seconds, then clears.
  useEffect(() => {
    if (save !== "saved") return undefined;
    const t = setTimeout(() => setSave("idle"), 2000);
    return () => clearTimeout(t);
  }, [save]);

  // Leaving the page sends anything still waiting, so a quick edit is not lost.
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (Object.keys(pending.current).length) sendPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function sendPending() {
    const batch = pending.current;
    pending.current = {};
    const ids = Object.keys(batch);
    if (!ids.length) return true;
    setSave("saving");
    try {
      await Promise.all(ids.map((id) => {
        const body = { ...batch[id] };
        if ("mileage" in body) body.mileage = body.mileage === "" ? null : Number(body.mileage);
        return api.patch(`/admin/api/dealer/buy/${id}`, body);
      }));
      setSave("saved");
      return true;
    } catch (e) {
      // Keep the edits so the next save tries again.
      for (const id of ids) pending.current[id] = { ...batch[id], ...pending.current[id] };
      setSave("error");
      toast("error", e.message);
      return false;
    }
  }

  // Shows the change at once and sends it after a short pause.
  function applyLocal(id, fields) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...fields } : i)));
    pending.current[id] = { ...pending.current[id], ...fields };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { sendPending(); }, 600);
  }

  if (items === null) {
    if (load.error) return <Alert tone="error">{load.error.message}</Alert>;
    return <div className="dk-buy-loading"><Loader2 size={18} className="spin" /></div>;
  }

  const counts = Object.fromEntries(TABS.map((t) => [t.value, items.filter((i) => t.match(i.status)).length]));
  const shown = items.filter((i) => TABS.find((t) => t.value === tab).match(i.status));
  const current = shown.find((i) => i.id === selId) ?? shown[0] ?? null;
  const f = current ? figures(current, target) : null;

  const edit = (fields) => { if (current) applyLocal(current.id, fields); };

  const setStatus = async (status) => {
    if (!current) return false;
    applyLocal(current.id, { status });
    clearTimeout(timer.current);
    return sendPending();
  };

  const pickTab = (t) => { setTab(t); setConfirming(false); };

  const addCar = async () => {
    setAdding(true);
    try {
      const row = await api.post("/admin/api/dealer/buy", { title: "", status: "watching", scheme: "Margin" });
      setItems((list) => [row, ...list]);
      setTab("active");
      setSelId(row.id);
      setConfirming(false);
      setTimeout(() => titleRef.current?.focus(), 0);
    } catch (e) {
      toast("error", e.message);
    } finally {
      setAdding(false);
    }
  };

  const removeCar = async () => {
    const ok = await setStatus("dropped");
    setConfirming(false);
    if (ok) toast("info", "Moved to Dropped.");
  };

  // For good, and only from the Dropped tab. Waiting edits are sent first, so none reach a deleted car.
  const deleteCar = async () => {
    const { id } = current;
    clearTimeout(timer.current);
    setDeleting(true);
    try {
      if (!(await sendPending())) return;
      await api.del(`/admin/api/dealer/buy/${id}`);
      delete pending.current[id];
      setItems((list) => list.filter((i) => i.id !== id));
      setConfirming(false);
      toast("success", "Car deleted.");
    } catch (e) {
      toast("error", e.message);
    } finally {
      setDeleting(false);
    }
  };
  const dropped = current?.status === "dropped";
  const askText = dropped ? `Delete ${current.title || "this car"} for good? This can't be undone.`
    : `Remove ${current?.title || "this car"} from your list? It moves to Dropped, where you can still see it.`;
  const sayYes = <Button variant="danger" busy={deleting || (dropped && save === "saving")} onClick={dropped ? deleteCar : removeCar}>{dropped ? "Yes, delete it" : "Yes, remove it"}</Button>;

  // Sends the car to the Stock Book's Add a car form, pre-filled from this item.
  const markBought = async () => {
    if (!current) return;
    const c = current;
    const ok = await setStatus("bought");
    if (!ok) return;
    try {
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({
        title: c.title || "", reg: c.reg || "", buy: c.buy ?? "", fees: c.fees ?? "",
        scheme: c.scheme || "Margin", mileage: c.mileage ?? null,
      }));
    } catch {
      toast("info", "Could not pass the details on. Type them into Add a car.");
    }
    navigate("/admin/stock");
  };

  const saveText = { saving: "Saving…", saved: "Saved", error: "Not saved" }[save] || "";

  if (ace) {
    return (
      <div className="ace-buy">
        <header className="ace-buy-head">
          <div>
            <h1>Cars to Buy</h1>
            <p className="muted small">Cars you are looking at. Pick one to see what it would make after everything.</p>
          </div>
          <div className="ace-buy-head-actions">
            <span className="ace-buy-save" role="status" aria-live="polite">{saveText}</span>
            <Button variant="primary" icon={Plus} busy={adding} onClick={addCar}>Add a car to the list</Button>
          </div>
        </header>

        {items.length === 0 ? (
          <div className="card ace-buy-empty">
            <Empty icon={Calculator} title="No cars on your list yet">
              Add the first car you are looking at. Type in the asking price and the costs to see what it would make.
            </Empty>
            <Button variant="primary" icon={Plus} busy={adding} onClick={addCar}>Add the first car</Button>
          </div>
        ) : (
          <div className="ace-buy-body">
            <section className="card ace-buy-list" aria-label="Cars on your list">
              <div className="ace-buy-list-head">
                <h2>Cars on your list</h2>
                <Segmented ariaLabel="Show cars"
                  options={TABS.map((t) => ({ value: t.value, label: `${t.label} (${counts[t.value]})` }))}
                  value={tab} onChange={pickTab} />
              </div>

              {shown.length === 0 ? (
                <div className="ace-buy-none">
                  {tab === "active" ? "No cars to look at right now. Add one to the list." :
                    tab === "bought" ? "Cars you mark as bought show here." : "Cars you remove show here."}
                </div>
              ) : (
                <ul className="ace-buy-rows">
                  {shown.map((i) => {
                    const r = figures(i, target);
                    const extra = [i.mileage ? `${Number(i.mileage).toLocaleString("en-GB")} miles` : "", i.source || ""]
                      .filter(Boolean).join(" · ");
                    return (
                      <li key={i.id}>
                        <button type="button" className="ace-buy-row" aria-pressed={current?.id === i.id}
                          onClick={() => { setSelId(i.id); setConfirming(false); }}>
                          <span className="ace-buy-pic" aria-hidden="true"><Car size={28} /></span>
                          <span className="ace-buy-row-main">
                            <b>{i.title || "Untitled car"}</b>
                            <span className="ace-buy-meta">{i.reg || "No reg yet"} · {STATUS_LABEL[i.status] || i.status}</span>
                            <span className="ace-buy-meta">
                              Asking {money(num(i.buy))} · {i.scheme === "Standard" ? "Standard VAT" : "Margin"}{extra ? ` · ${extra}` : " · No mileage or source yet"}
                            </span>
                            <span className={`ace-buy-profit ${r.profit >= 0 ? "is-good" : "is-bad"}`}>
                              {money(r.profit)} profit
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="ace-buy-list-foot">
                <Button icon={Plus} busy={adding} onClick={addCar}>Add a car to the list</Button>
              </div>
            </section>

            {current && f && (
              <section className="card ace-buy-calc" aria-label="Deal calculator">
                <div className="ace-buy-calc-head">
                  <h2>Deal calculator</h2>
                  <span className={`ace-buy-badge ace-buy-badge-${current.status}`}>{STATUS_LABEL[current.status]}</span>
                </div>

                <div className="ace-buy-calc-cols">
                  <div className="ace-buy-fields">
                    <Field label="Car" className="ace-buy-full">
                      <input ref={titleRef} className="input" value={current.title ?? ""}
                        placeholder="Make, model and trim"
                        onChange={(e) => edit({ title: e.target.value })} />
                    </Field>
                    <Field label="Reg">
                      <input className="input" value={current.reg ?? ""} onChange={(e) => edit({ reg: e.target.value })} />
                    </Field>
                    <Field label="Mileage">
                      <input className="input" inputMode="numeric" value={current.mileage ?? ""}
                        onChange={(e) => edit({ mileage: e.target.value.replace(/[^0-9]/g, "") })} />
                    </Field>
                    <div className="ace-buy-full">
                      <BuyingCheck key={current.id} reg={current.reg} mileage={current.mileage} target={target}
                        mostToPay={(sale) => figures({ ...current, sale }, target).maxBuy}
                        onUse={({ sale, title }) => edit({ sale, ...(!current.title && title ? { title } : {}) })} />
                    </div>
                    <Field label="Link" className="ace-buy-full">
                      <input className="input" type="url" inputMode="url" value={current.link ?? ""}
                        placeholder="https://"
                        onChange={(e) => edit({ link: e.target.value })} />
                    </Field>
                    <Field label="Where you found it" className="ace-buy-full">
                      <input className="input" value={current.source ?? ""}
                        onChange={(e) => edit({ source: e.target.value })} />
                    </Field>
                    <h3 className="ace-buy-full">Price</h3>
                    <Field label="Buy price">
                      <MoneyInput value={current.buy ?? ""} onChange={(v) => edit({ buy: v })} />
                    </Field>
                    <Field label="Expected sale price">
                      <MoneyInput value={current.sale ?? ""} onChange={(v) => edit({ sale: v })} />
                    </Field>
                    <h3 className="ace-buy-full">Costs</h3>
                    {COST_FIELDS.map(([k, label]) => (
                      <Field key={k} label={label}>
                        <MoneyInput value={current[k] ?? ""} onChange={(v) => edit({ [k]: v })} />
                      </Field>
                    ))}
                    <div className="ace-buy-full">
                      <span className="ace-buy-label">VAT scheme</span>
                      <Segmented ariaLabel="VAT scheme" options={SCHEME_OPTIONS} value={current.scheme || "Margin"}
                        onChange={(v) => edit({ scheme: v })} />
                      <div className="ace-buy-hint">
                        Margin: VAT is charged only on the profit. Standard: VAT is charged on the full sale price.
                      </div>
                    </div>
                  </div>

                  <div className="ace-buy-result">
                    <AceGauge profit={f.profit} pct={f.pct} />

                    <div className="ace-buy-lines">
                      <div><span>Sale price</span><span>{money(f.sale)}</span></div>
                      <div><span>Buy price</span><span className="is-bad">-{money(f.buy)}</span></div>
                      <div>
                        <span>Costs, {plural(f.itemsCount, "item")}</span><span className="is-bad">-{money(f.costs)}</span>
                      </div>
                      <div>
                        <span>{current.scheme === "Standard" ? "VAT on sale, less VAT on purchase" : "VAT on the margin"}</span>
                        {f.vat < 0
                          ? <span className="is-good">+{money(-f.vat)}</span>
                          : <span className="is-bad">-{money(f.vat)}</span>}
                      </div>
                      <div className="ace-buy-total">
                        <b>Profit</b>
                        <b className={f.profit >= 0 ? "is-good" : "is-bad"}>{money(f.profit)}</b>
                      </div>
                    </div>

                    <div className="ace-buy-bid">
                      <div>
                        <span className="ace-buy-hint">Most to pay for a profit of</span>
                        <MoneyInput value={String(target)} aria-label="Target profit"
                          onChange={(v) => {
                            const n = num(v);
                            setTargetState(n);
                            writeTarget(n);
                          }} />
                      </div>
                      <div className="ace-buy-bid-right">
                        <span className="ace-buy-hint">Highest bid</span>
                        <b>{money(f.maxBuy)}</b>
                      </div>
                    </div>

                    <div className="ace-buy-actions">
                      <Button size="sm" variant="danger" icon={dropped ? Trash2 : X} onClick={() => setConfirming(true)}>{dropped ? "Delete for good" : "Remove"}</Button>
                      <Button size="sm" icon={Check} onClick={() => setStatus("offered")}>Mark as offered</Button>
                      <Button variant="primary" icon={Check} onClick={markBought}>Mark as bought</Button>
                    </div>

                    {confirming && (
                      <div className="ace-buy-confirm" role="alert">
                        <p>{askText}</p>
                        <div>
                          {sayYes}
                          <Button onClick={() => setConfirming(false)}>Keep it</Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="dk-buy">
      <style>{`
        .dk-buy { display: flex; flex-direction: column; gap: 16px; }
        .dk-buy-loading { display: grid; place-items: center; padding: 40px 0; color: var(--muted); }
        .dk-buy-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
        .dk-buy-chip { width: 44px; height: 44px; border-radius: 12px; background: #2F6FD0; color: #fff;
          display: grid; place-items: center; flex: none; }
        .dk-buy-head-text { flex: 1; min-width: 220px; }
        .dk-buy-head-text p { margin: 4px 0 0; }
        .dk-buy-head-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        .dk-buy-save { font-size: 13px; color: var(--muted); min-width: 70px; text-align: right; }
        .dk-buy-body { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 16px; align-items: start; }
        .dk-buy-list { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
        .dk-buy-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .dk-buy-card { position: relative; display: flex; gap: 12px; align-items: center; justify-content: space-between;
          text-align: left; font: inherit; color: inherit; background: var(--surface); border: 1px solid var(--border);
          border-radius: var(--radius); box-shadow: inset 5px 0 0 var(--strip, transparent), var(--card-shadow);
          padding: 14px 14px 14px 18px; cursor: pointer; min-width: 0; }
        .dk-buy-card[aria-pressed="true"] { border-color: var(--ink); box-shadow: inset 5px 0 0 var(--strip, transparent), 0 0 0 1px var(--ink); }
        .dk-buy-card-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
        .dk-buy-title { font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
        .dk-buy-meta, .dk-buy-ask { font-size: 13px; color: var(--muted); }
        .dk-buy-ask b { color: var(--ink); font-weight: 500; }
        .dk-buy-badge { align-self: flex-start; display: inline-block; font-size: 12px; font-weight: 500;
          padding: 2px 10px; border-radius: 999px; background: var(--gray-soft); color: var(--gray); margin-top: 4px; }
        .dk-buy-badge-offered { background: var(--blue-bg); color: var(--blue); }
        .dk-buy-badge-bought { background: var(--green-bg); color: var(--green); }
        .dk-buy-badge-dropped { background: var(--red-bg); color: var(--red); }
        .dk-buy-gauge { width: 96px; flex: none; text-align: center; }
        .dk-buy-gauge svg { width: 72px; height: 42px; display: block; margin: 0 auto; }
        .dk-buy-gauge b { font-size: 13px; font-weight: 600; display: block; margin-top: -4px; white-space: nowrap; }
        .dk-buy-none { padding: 20px; color: var(--muted); }
        .dk-buy-calc { padding: 0; overflow: hidden; } /* not sticky: it is taller than the screen, so its buttons would be out of reach beside a long list */
        .dk-buy-calc-head { display: flex; align-items: center; justify-content: space-between; gap: 10px;
          padding: 16px 18px; border-bottom: 1px solid var(--border); }
        .dk-buy-calc-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
        .dk-buy-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .dk-buy-full { grid-column: 1 / -1; }
        .dk-buy-sub { grid-column: 1 / -1; font-size: 12px; font-weight: 500; color: var(--muted);
          text-transform: uppercase; letter-spacing: .04em; margin-top: 4px; }
        .dk-buy-hint { font-size: 12px; color: var(--muted); }
        .dk-buy-rows { display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
        .dk-buy-row { display: flex; justify-content: space-between; gap: 12px; }
        .dk-buy-row span:first-child { color: var(--muted); }
        .dk-buy-profit { display: flex; justify-content: space-between; align-items: center; gap: 12px;
          border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 16px 18px; }
        .dk-buy-profit-num { font-size: 30px; font-weight: 600; }
        .dk-buy-max { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px;
          background: var(--surface-2); border-radius: var(--radius-sm); padding: 14px 16px; }
        .dk-buy-max-right { text-align: right; }
        .dk-buy-max-right b { font-size: 20px; font-weight: 600; }
        .dk-buy-max .money-input { max-width: 160px; margin-top: 6px; }
        .dk-buy-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .dk-buy-confirm { border: 1px solid var(--red); background: var(--red-bg); color: var(--red);
          border-radius: var(--radius-sm); padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
        .dk-buy-confirm p { margin: 0; color: var(--ink); }
        .dk-buy-confirm div { display: flex; gap: 8px; flex-wrap: wrap; }
        .dk-buy-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 20px; text-align: center; }
        .dk-buy-empty .empty { border: 0; }
        @media (max-width: 960px) {
          .dk-buy-body { grid-template-columns: minmax(0, 1fr); }
          .dk-buy-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
          .dk-buy-max, .dk-buy-profit { flex-wrap: wrap; }
        }
        @media (max-width: 600px) {
          .dk-buy-head-text { min-width: 0; }
          .dk-buy-calc-head { flex-wrap: wrap; }
          .dk-buy-cards { grid-template-columns: minmax(0, 1fr); }
          .dk-buy-grid { grid-template-columns: minmax(0, 1fr); }
          .dk-buy-head-actions { width: 100%; justify-content: space-between; }
          .dk-buy-profit-num { font-size: 26px; }
          .dk-buy .input { min-height: 40px; min-width: 0; max-width: 100%; }
          .dk-buy .btn { min-height: 40px; }
          .dk-buy .segmented { display: flex; width: 100%; }
          .dk-buy .segmented button { flex: 1 1 auto; min-height: 40px; justify-content: center; padding: 6px 8px; white-space: nowrap; }
          .dk-buy-title, .dk-buy-meta, .dk-buy-ask, .dk-buy-hint, .dk-buy-row span:first-child, .dk-buy-confirm p, .dk-buy-badge {
            overflow-wrap: anywhere; }
          .dk-buy-row > :last-child { flex: none; white-space: nowrap; }
          .dk-buy-max > div { flex: 1 1 160px; min-width: 0; }
          .dk-buy-actions .btn, .dk-buy-confirm .btn { flex: 1 1 auto; }
        }
      `}</style>

      <header className="dk-buy-head">
        <span className="dk-buy-chip" aria-hidden="true"><Calculator size={22} /></span>
        <div className="dk-buy-head-text">
          <h1>Cars to Buy</h1>
          <p className="muted small">Cars you are looking at. Pick one to see what it would make after everything.</p>
        </div>
        <div className="dk-buy-head-actions">
          <span className="dk-buy-save" role="status" aria-live="polite">{saveText}</span>
          <Button variant="primary" icon={Plus} busy={adding} onClick={addCar}>Add a car to the list</Button>
        </div>
      </header>

      {items.length === 0 ? (
        <div className="card dk-buy-empty">
          <Empty icon={Calculator} title="No cars on your list yet">
            Add the first car you are looking at. Type in the asking price and the costs to see what it would make.
          </Empty>
          <Button variant="primary" icon={Plus} busy={adding} onClick={addCar}>Add the first car</Button>
        </div>
      ) : (
        <div className="dk-buy-body">
          <section className="dk-buy-list" aria-label="Cars on your list">
            <Segmented ariaLabel="Show cars"
              options={TABS.map((t) => ({ value: t.value, label: `${t.label} (${counts[t.value]})` }))}
              value={tab} onChange={pickTab} />

            {shown.length === 0 ? (
              <div className="card dk-buy-none">
                {tab === "active" ? "No cars to look at right now. Add one to the list." :
                  tab === "bought" ? "Cars you mark as bought show here." : "Cars you remove show here."}
              </div>
            ) : (
              <div className="dk-buy-cards">
                {shown.map((i) => {
                  const r = figures(i, target);
                  const meta = [i.mileage ? `${Number(i.mileage).toLocaleString("en-GB")} miles` : "", i.source || ""]
                    .filter(Boolean).join(" · ");
                  return (
                    <button key={i.id} type="button" className="dk-buy-card"
                      aria-pressed={current?.id === i.id}
                      style={{ "--strip": toneColor(r.profit) }}
                      onClick={() => { setSelId(i.id); setConfirming(false); }}>
                      <div className="dk-buy-card-main">
                        <span className="dk-buy-title">{i.title || "Untitled car"}</span>
                        <span className="dk-buy-meta">{meta || "No mileage or source yet"}</span>
                        <span className="dk-buy-ask">
                          Asking <b>{money(num(i.buy))}</b> · {i.scheme === "Standard" ? "Standard VAT" : "Margin"}
                        </span>
                        <span className={`dk-buy-badge dk-buy-badge-${i.status}`}>{STATUS_LABEL[i.status] || i.status}</span>
                      </div>
                      <Gauge profit={r.profit} />
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {current && f && (
            <aside className="card dk-buy-calc" aria-label="Deal calculator">
              <div className="dk-buy-calc-head">
                <h2>Deal calculator</h2>
                <span className={`dk-buy-badge dk-buy-badge-${current.status}`}>{STATUS_LABEL[current.status]}</span>
              </div>

              <div className="dk-buy-calc-body">
                <div className="dk-buy-grid">
                  <label className="field dk-buy-full">
                    <span className="field-label">Car</span>
                    <input ref={titleRef} className="input" value={current.title ?? ""}
                      placeholder="Make, model and trim"
                      onChange={(e) => edit({ title: e.target.value })} />
                  </label>
                  <Field label="Reg">
                    <input className="input" value={current.reg ?? ""} onChange={(e) => edit({ reg: e.target.value })} />
                  </Field>
                  <Field label="Mileage">
                    <input className="input" inputMode="numeric" value={current.mileage ?? ""}
                      onChange={(e) => edit({ mileage: e.target.value.replace(/[^0-9]/g, "") })} />
                  </Field>
                  <div className="dk-buy-full">
                    <BuyingCheck key={current.id} reg={current.reg} mileage={current.mileage} target={target}
                      mostToPay={(sale) => figures({ ...current, sale }, target).maxBuy}
                      onUse={({ sale, title }) => edit({ sale, ...(!current.title && title ? { title } : {}) })} />
                  </div>
                  <Field label="Link" className="dk-buy-full">
                    <input className="input" type="url" inputMode="url" value={current.link ?? ""}
                      placeholder="https://"
                      onChange={(e) => edit({ link: e.target.value })} />
                  </Field>
                  <Field label="Where you found it" className="dk-buy-full">
                    <input className="input" value={current.source ?? ""}
                      onChange={(e) => edit({ source: e.target.value })} />
                  </Field>

                  <div className="dk-buy-sub">Price</div>
                  <Field label="Buy price">
                    <MoneyInput value={current.buy ?? ""} onChange={(v) => edit({ buy: v })} />
                  </Field>
                  <Field label="Expected sale price">
                    <MoneyInput value={current.sale ?? ""} onChange={(v) => edit({ sale: v })} />
                  </Field>

                  <div className="dk-buy-sub">Costs</div>
                  {COST_FIELDS.map(([k, label]) => (
                    <Field key={k} label={label}>
                      <MoneyInput value={current[k] ?? ""} onChange={(v) => edit({ [k]: v })} />
                    </Field>
                  ))}

                  <div className="dk-buy-full">
                    <span className="field-label" style={{ display: "block", fontSize: 13, color: "var(--text-2)", marginBottom: 6 }}>VAT scheme</span>
                    <Segmented ariaLabel="VAT scheme" options={SCHEME_OPTIONS} value={current.scheme || "Margin"}
                      onChange={(v) => edit({ scheme: v })} />
                    <div className="dk-buy-hint" style={{ marginTop: 6 }}>
                      Margin: VAT is charged only on the profit. Standard: VAT is charged on the full sale price.
                    </div>
                  </div>
                </div>

                <div className="dk-buy-rows">
                  <div className="dk-buy-row"><span>Sale price</span><b>{money(f.sale)}</b></div>
                  <div className="dk-buy-row"><span>Buy price</span><span>-{money(f.buy)}</span></div>
                  <div className="dk-buy-row">
                    <span>Costs, {plural(f.itemsCount, "item")}</span><span>-{money(f.costs)}</span>
                  </div>
                  <div className="dk-buy-row">
                    <span>{current.scheme === "Standard" ? "VAT on sale, less VAT on purchase" : "VAT on the margin"}</span>
                    <span>{f.vat < 0 ? `+${money(-f.vat)}` : `-${money(f.vat)}`}</span>
                  </div>
                </div>

                <div className="dk-buy-profit">
                  <div>
                    <b>Profit</b>
                    <div className="dk-buy-hint">{f.pct.toFixed(1)}% of the sale price</div>
                  </div>
                  <b className="dk-buy-profit-num" style={{ color: f.profit >= 0 ? "var(--green)" : "var(--red)" }}>
                    {money(f.profit)}
                  </b>
                </div>

                <div className="dk-buy-max">
                  <div>
                    <div className="dk-buy-hint">Most to pay for a profit of</div>
                    <MoneyInput value={String(target)} aria-label="Target profit"
                      onChange={(v) => {
                        const n = num(v);
                        setTargetState(n);
                        writeTarget(n);
                      }} />
                  </div>
                  <div className="dk-buy-max-right">
                    <div className="dk-buy-hint">Highest bid</div>
                    <b>{money(f.maxBuy)}</b>
                  </div>
                </div>

                <div className="dk-buy-actions">
                  <Button variant="primary" icon={Check} onClick={markBought}>Mark as bought</Button>
                  <Button onClick={() => setStatus("offered")}>Mark as offered</Button>
                  <Button variant="danger" icon={Trash2} onClick={() => setConfirming(true)}>{dropped ? "Delete for good" : "Remove"}</Button>
                </div>

                {confirming && (
                  <div className="dk-buy-confirm" role="alert">
                    <p>{askText}</p>
                    <div>
                      {sayYes}
                      <Button onClick={() => setConfirming(false)}>Keep it</Button>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
