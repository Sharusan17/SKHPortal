import { useEffect, useRef, useState } from "react";
import { ArrowRight, Car, FileText, Loader2, Phone, Plus, Search, Trash2, Users } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Badge, Button, Empty, PageHeader, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { money, shortDate, todayIso } from "../../format.js";
import { navigate } from "../../router.js";
import { AFT_CSS, CallBacksPanel } from "./CallBacks.jsx";
import { deleteCustomer } from "./CustomerPage.jsx";
import { photoUrl } from "../stock/CarPhotos.jsx";
import "../../ace/customers.css";

const AVATAR_COLOURS = ["#2F6FD0", "#14244F", "#15803D", "#B45309", "#7C3A0B", "#6D4AB0"];

const initialsOf = (name = "") =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

// The same customer always gets the same colour.
const colourOf = (key = "") => {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLOURS[h % AVATAR_COLOURS.length];
};

const compact = (s = "") => s.replace(/\s+/g, "").toLowerCase();

// Whole days from today to an ISO date (negative when the date has passed).
const daysUntil = (iso) => {
  if (!iso) return null;
  const a = new Date(`${todayIso()}T00:00:00`);
  const b = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Math.round((b - a) / 86400000);
};

// MOT due within the next 30 days (not yet passed).
const motSoon = (iso) => {
  const d = daysUntil(iso);
  return d !== null && d >= 0 && d <= 30;
};

function invoiceStatus(inv) {
  if (inv.void) return { label: "Void", tone: "gray" };
  if (Number(inv.owed) <= 0) return { label: "Paid", tone: "green" };
  if (Number(inv.paid) > 0) return { label: "Part paid", tone: "orange" };
  return { label: "Unpaid", tone: "red" };
}

const linkedId = () => new URLSearchParams(window.location.search).get("c");

const go = (url) => (e) => {
  e.preventDefault();
  navigate(url);
};

const CSS = `
  .dk-cust-calls { margin-top: 20px; max-width: 760px; }
  .dk-cust { display: grid; gap: 20px; }
  .dk-cust-head { display: flex; gap: 14px; align-items: center; }
  .dk-cust-head h1 { font-size: 28px; }
  .dk-cust-head p { margin: 4px 0 0; }
  .dk-cust-chip { width: 48px; height: 48px; border-radius: 14px; background: #15803D; color: #fff;
    display: grid; place-items: center; flex: none; }
  .dk-cust-grid { display: grid; grid-template-columns: minmax(260px, 330px) minmax(0, 1fr); gap: 16px; align-items: start; }
  .dk-cust-list-card { padding: 14px 10px 8px; min-width: 0; }
  .dk-cust-search { display: flex; align-items: center; gap: 8px; background: var(--panel-2); border-radius: var(--radius-sm);
    padding: 10px 12px; color: var(--muted); margin: 0 4px 8px; }
  .dk-cust-search input { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 14px;
    color: var(--ink); outline: none; padding: 0; }
  .dk-cust-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .dk-cust-item { width: 100%; display: flex; gap: 12px; align-items: center; padding: 10px 12px; border: 0;
    border-radius: var(--radius-sm); background: transparent; text-align: left; cursor: pointer; font: inherit; color: var(--ink); }
  .dk-cust-item:hover { background: var(--w-soft, #FAFAFA); }
  .dk-cust-item.on { background: var(--panel-2); }
  .dk-cust-item:focus-visible, .dk-cust-row:focus-visible { outline: 2px solid #15803D; outline-offset: 2px; }
  .dk-cust-item-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
  .dk-cust-item-text b { font-weight: 500; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dk-cust-av { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; color: #fff;
    font-size: 13px; font-weight: 500; flex: none; }
  .dk-cust-av.lg { width: 76px; height: 76px; font-size: 24px; border: 4px solid var(--surface); }
  .dk-cust-plate { display: inline-block; width: fit-content; background: #FFD23F; color: #111; font-weight: 600;
    letter-spacing: .03em; border-radius: 6px; padding: 1px 8px; font-size: 12.5px; white-space: nowrap;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .12); }
  .dk-cust-mot { flex: none; background: var(--orange-bg); color: var(--orange); font-size: 11px; font-weight: 600;
    border-radius: 999px; padding: 3px 8px; }
  .dk-cust-none { margin: 8px 12px; }
  .dk-cust-main { display: grid; gap: 16px; min-width: 0; }
  .dk-cust-detail { padding: 0; overflow: hidden; min-width: 0; }
  .dk-cust-banner { height: 72px; background: var(--good-bg, #EDF7F0); position: relative; overflow: hidden; }
  .dk-cust-banner::after { content: ""; position: absolute; right: -40px; top: -60px; width: 180px; height: 180px;
    border-radius: 50%; background: rgba(21, 128, 61, .08); }
  .dk-cust-id { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; padding: 0 20px 20px; margin-top: -32px;
    position: relative; }
  .dk-cust-who { flex: 1; min-width: 0; }
  .dk-cust-who h2 { font-size: 22px; font-weight: 700; overflow-wrap: anywhere; }
  .dk-cust-who p { margin: 4px 0 0; overflow-wrap: anywhere; }
  .dk-cust-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .dk-cust-figs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding: 0 20px 20px; }
  .dk-cust-fig { background: var(--surface-2); border-radius: var(--radius-sm); padding: 12px 14px; min-width: 0;
    display: flex; flex-direction: column; gap: 4px; }
  .dk-cust-fig span { font-size: 12.5px; color: var(--muted); }
  .dk-cust-fig b { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .dk-cust-fig.red b { color: var(--red); }
  .dk-cust-fig.orange b { color: var(--orange); }
  .dk-cust-block h3 { font-size: 16px; margin-bottom: 8px; }
  .dk-cust-rows { list-style: none; margin: 0; padding: 0; }
  .dk-cust-rows li + li { border-top: 1px solid var(--w-line, rgba(28, 45, 107, .08)); }
  .dk-cust-row { display: flex; align-items: center; gap: 12px; padding: 12px 4px; color: var(--ink);
    text-decoration: none; min-width: 0; border-radius: 8px; }
  .dk-cust-row:hover { background: var(--w-soft, #FAFAFA); }
  .dk-cust-row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .dk-cust-row-text b { font-weight: 500; overflow-wrap: anywhere; }
  .dk-cust-money { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dk-cust-late { color: var(--red); }
  .dk-cust-soon { color: var(--orange); }
  @media (max-width: 900px) {
    .dk-cust { min-width: 0; }
    .dk-cust-grid { grid-template-columns: minmax(0, 1fr); }
    .dk-cust-main { min-width: 0; }
    .dk-cust-head h1 { font-size: 22px; }
    .dk-cust-head > div { min-width: 0; }
    .dk-cust-chip { width: 40px; height: 40px; border-radius: 12px; }
    .dk-cust-search { min-height: 44px; }
    .dk-cust-item-text b { white-space: normal; overflow-wrap: anywhere; }
    .dk-cust-plate { max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
    .dk-cust-id { padding: 0 16px 16px; }
    .dk-cust-who h2, .dk-cust-who p { min-width: 0; }
    .dk-cust-figs { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0 16px 16px; }
    .dk-cust-actions { width: 100%; }
    .dk-cust-actions .btn { flex: 1 1 auto; justify-content: center; min-height: 40px; max-width: 100%; }
    .dk-cust-row { flex-wrap: wrap; }
    .dk-cust-row-text { flex: 1 1 140px; }
    .dk-cust-money { white-space: normal; }
  }
  @media (max-width: 600px) {
    .dk-cust-id { gap: 12px; }
    .dk-cust-row { padding: 12px 2px; }
  }
  @media (max-width: 360px) {
    .dk-cust-figs { gap: 8px; padding: 0 12px 12px; }
    .dk-cust-id { padding: 0 12px 14px; }
    .dk-cust-fig { padding: 10px 10px; }
  }
`;

export default function CustomersPage() {
  const { version, refresh, site } = useApp();
  // ACE's list has everyone who bought, asked or reserved, each with their own page; the other has buyers.
  const ace = site?.business === "ace";
  const load = useLoad(() => (ace
    ? api.get("/admin/api/dealer/people").then((d) => ({ customers: d.people.map((p) => ({ ...p, key: p.id })) }))
    : api.get("/admin/api/dealer/customers")), [version, ace]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null);
  const [linked, setLinked] = useState(linkedId); // ?c=<id>: someone picked in the top search
  useEffect(() => {
    const on = () => { const id = linkedId(); if (id) { setLinked(id); setPicked(null); setQ(""); } };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  const [addCall, busy] = useAction();
  const [callForm, setCallForm] = useState(false); // ACE's add a call back form
  const detailRef = useRef(null);

  // On small screens the detail stacks under the list, so bring it into view when a customer is picked.
  const pick = (key) => {
    setPicked(key);
    if (window.matchMedia(`(max-width: ${ace ? 1100 : 900}px)`).matches) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const customers = load.data?.customers ?? [];
  const needle = q.trim().toLowerCase();
  const needleCompact = compact(needle);

  const matches = (c) => {
    if (!needle) return true;
    const texts = [c.name, c.phone, c.email].map((v) => (v || "").toLowerCase());
    const regs = [...c.cars, ...(c.lead_cars || [])].map((car) => compact(car.reg || ""));
    return texts.some((t) => t.includes(needle) || compact(t).includes(needleCompact))
      || regs.some((r) => r.includes(needleCompact));
  };
  const shown = customers.filter(matches);
  // While searching, whoever is open is someone the search found.
  const selected = shown.find((c) => c.key === picked) || shown.find((c) => c.id === linked) || shown[0]
    || customers.find((c) => c.key === picked) || customers[0];
  // The reserved or enquired-about car a search by reg found someone by.
  const foundBy = (c) => (needleCompact && !c.cars.some((car) => compact(car.reg || "").includes(needleCompact))
    && (c.lead_cars || []).find((car) => car.reg && compact(car.reg).includes(needleCompact))) || null;

  const callBack = (c) => addCall(async () => {
    await api.post("/admin/api/dealer/calls", {
      name: c.name,
      phone: c.phone || undefined,
      reason: "Follow up",
      due_at: `${todayIso()}T17:00`,
    });
    refresh(); // the call backs list picks it up
    return { message: `Call back added for ${c.name}.` };
  });

  if (ace) {
    const openCallForm = () => {
      setCallForm(true);
      setTimeout(() => {
        document.getElementById("call-backs")?.scrollIntoView({ behavior: "smooth", block: "center" });
        document.querySelector("#call-backs form input")?.focus({ preventScroll: true });
      }, 0);
    };
    const callBacks = <CallBacksPanel showForm={callForm} setShowForm={setCallForm} />;
    return (
      <div className="ace-cust">
        <style>{AFT_CSS}</style>
        <PageHeader title="Customers" subtitle="Everyone you have sold to or spoken to, and who to ring back."
          actions={<Button variant="primary" icon={Phone} onClick={openCallForm}>Add a call back</Button>} />
        {load.error && (
          <Alert tone="error" title="Could not load customers">
            {load.error.message}{" "}
            <Button size="sm" onClick={load.reload}>Try again</Button>
          </Alert>
        )}
        {!load.data && !load.error && <div className="muted"><Loader2 size={18} className="spin" /> Loading customers</div>}
        {load.data && customers.length === 0 && (
          <section className="card">
            <Empty icon={Users} title="No customers yet">
              People appear here when they buy a car, ask about one on your website, or you add them as a lead.
            </Empty>
          </section>
        )}
        {selected && (
          <div className="ace-cust-grid">
            <section className="card ace-cust-list">
              <header className="ace-cust-listhead">
                <h2>Customers</h2>
                <strong className="ace-cust-total num">{customers.length}</strong>
              </header>
              <label className="ace-cust-search">
                <Search size={16} aria-hidden="true" />
                <input type="search" placeholder="Name, phone, email or reg" value={q}
                  onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
              </label>
              {shown.length === 0 ? (
                <p className="muted ace-cust-none">No customers match &ldquo;{q.trim()}&rdquo;.</p>
              ) : (
                <ul className="ace-cust-items">
                  {shown.map((c) => {
                    const active = c.key === selected.key;
                    const n = c.cars.length;
                    const lead = foundBy(c);
                    return (
                      <li key={c.key}>
                        <button type="button" className={`ace-cust-item ${active ? "on" : ""}`}
                          onClick={() => pick(c.key)} aria-current={active ? "true" : undefined}>
                          <span className="ace-cust-av">{initialsOf(c.name)}</span>
                          <span className="ace-cust-item-text">
                            <b>{c.name}</b>
                            <span className="ace-cust-line">
                              {(lead || c.cars[0])?.reg && <span className="ace-cust-plate">{(lead || c.cars[0]).reg}</span>}
                              <span>{lead ? (lead.status === "Reserved" ? "Reserved" : `Lead · ${lead.status}`)
                                : <>{n ? `${n} car${n === 1 ? "" : "s"}` : "No car yet"} · {money(c.spent)}</>}</span>
                            </span>
                          </span>
                          {motSoon(c.next_mot) && <span className="ace-cust-mot">MOT</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className="ace-cust-main" ref={detailRef}>
              <section className="card ace-cust-id">
                <div className="ace-cust-idrow">
                  <span className="ace-cust-av lg">
                    {initialsOf(selected.name)}
                  </span>
                  <div className="ace-cust-who">
                    <h2>{selected.name}</h2>
                    <p className="muted">
                      {[selected.phone, selected.email, selected.address].filter(Boolean).join(" · ")
                        || "No contact details yet"}
                    </p>
                  </div>
                </div>
                <div className="ace-cust-acts">
                  <Button variant="primary" size="sm" icon={Plus} onClick={() => navigate("/admin/invoices")}>
                    New invoice
                  </Button>
                  <Button size="sm" variant="secondary" icon={Phone} busy={busy} onClick={() => callBack(selected)}>
                    Add call back
                  </Button>
                  <Button size="sm" icon={ArrowRight} onClick={() => navigate(`/admin/customer/${selected.id}`)}>
                    Open customer
                  </Button>
                </div>
                <div className="ace-cust-figs">
                  <div className="ace-cust-fig"><span>Cars</span><b>{selected.cars.length}</b></div>
                  <div className="ace-cust-fig"><span>Spent</span><b>{money(selected.spent)}</b></div>
                  <div className={`ace-cust-fig ${Number(selected.owed) > 0 ? "red" : ""}`}>
                    <span>Owed</span><b>{money(selected.owed)}</b>
                  </div>
                  <div className={`ace-cust-fig ${motSoon(selected.next_mot) ? "orange" : ""}`}>
                    <span>Next MOT</span><b>{selected.next_mot ? shortDate(selected.next_mot) : "None"}</b>
                  </div>
                </div>
              </section>

              <div className="ace-cust-two">
                <section className="card ace-cust-block">
                  <h3>Cars</h3>
                  {selected.cars.length === 0 ? (
                    <p className="muted">No cars yet.</p>
                  ) : (
                    <ul className="ace-cust-rows">
                      {selected.cars.map((car) => {
                        const d = daysUntil(car.mot_expiry);
                        const motClass = d === null ? "" : d < 0 ? "ace-cust-late" : d <= 30 ? "ace-cust-soon" : "";
                        const sub = [
                          car.sale_date && `Sold ${shortDate(car.sale_date)}`,
                          car.mot_expiry && `MOT ${shortDate(car.mot_expiry)}`,
                        ].filter(Boolean);
                        return (
                          <li key={car.car_id}>
                            <a className="ace-cust-row" href={`/admin/car/${car.car_id}`}
                              onClick={go(`/admin/car/${car.car_id}`)}>
                              {car.photo_id
                                ? <img className="ace-cust-pic" src={photoUrl(car.photo_id)} alt="" loading="lazy" />
                                : <span className="ace-cust-pic is-empty" aria-hidden="true"><Car size={22} /></span>}
                              <span className="ace-cust-row-text">
                                <b>{car.make_model}</b>
                                {car.reg && <span className="ace-cust-plate">{car.reg}</span>}
                                <span className={`ace-cust-sub ${motClass}`}>{sub.join(" · ") || "No dates yet"}</span>
                              </span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {selected.lead_cars.length > 0 && (
                    <div className="ace-cust-leads">
                      <h3>Reserved and asked about</h3>
                      <ul className="ace-cust-rows">
                        {selected.lead_cars.map((car, i) => {
                          const inside = (
                            <span className="ace-cust-row-text">
                              <b>{car.make_model || "Car"}</b>
                              {car.reg && <span className="ace-cust-plate">{car.reg}</span>}
                              <span className="ace-cust-sub">{car.status}</span>
                            </span>
                          );
                          return (
                            <li key={i}>{car.car_id
                              ? <a className="ace-cust-row" href={`/admin/car/${car.car_id}`}>{inside}</a>
                              : <div className="ace-cust-row">{inside}</div>}</li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </section>

                <section className="card ace-cust-block">
                  <h3>Invoices</h3>
                  {selected.invoices.length === 0 ? (
                    <Empty icon={FileText} title="No invoices yet">
                      Invoices for this customer will show here.
                    </Empty>
                  ) : (
                    <ul className="ace-cust-rows">
                      {selected.invoices.map((inv) => {
                        const st = invoiceStatus(inv);
                        return (
                          <li key={inv.id}>
                            <a className="ace-cust-row" href="/admin/invoices" onClick={go("/admin/invoices")}>
                              <span className="ace-cust-row-text">
                                <b>{inv.invoice_no}</b>
                                <span className="ace-cust-sub">{shortDate(inv.invoice_date)}</span>
                              </span>
                              <span className="ace-cust-money">{money(inv.total)}</span>
                              <Badge tone={st.tone}>{st.label}</Badge>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>

              {callBacks}
            </div>
          </div>
        )}
        {!selected && callBacks}
      </div>
    );
  }

  let body;
  if (load.error) {
    body = (
      <Alert tone="error" title="Could not load customers">
        {load.error.message}{" "}
        <Button size="sm" onClick={load.reload}>Try again</Button>
      </Alert>
    );
  } else if (!load.data) {
    body = <div className="muted"><Loader2 size={18} className="spin" /> Loading customers</div>;
  } else if (customers.length === 0) {
    body = (
      <section className="card">
        <Empty icon={Users} title="No customers yet">
          {ace ? "People appear here when they buy a car, ask about one on your website, or you add them as a lead."
            : "Customers appear here once an invoice has a buyer's name on it."}
        </Empty>
      </section>
    );
  } else {
    const soon = selected && motSoon(selected.next_mot);
    body = (
      <div className="dk-cust-grid">
        <section className="card dk-cust-list-card">
          <label className="dk-cust-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Name, phone, email or reg" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
          </label>
          {shown.length === 0 ? (
            <p className="muted dk-cust-none">No customers match &ldquo;{q.trim()}&rdquo;.</p>
          ) : (
            <ul className="dk-cust-list">
              {shown.map((c) => {
                const active = selected && c.key === selected.key;
                return (
                  <li key={c.key}>
                    <button type="button" className={`dk-cust-item ${active ? "on" : ""}`}
                      onClick={() => pick(c.key)} aria-current={active ? "true" : undefined}>
                      <span className="dk-cust-av" style={{ background: colourOf(c.key) }}>{initialsOf(c.name)}</span>
                      <span className="dk-cust-item-text">
                        <b>{c.name}</b>
                        {c.cars[0] ? <span className="dk-cust-plate">{c.cars[0].reg}</span>
                          : <span className="small muted">No car yet</span>}
                      </span>
                      {motSoon(c.next_mot) && <span className="dk-cust-mot">MOT</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected && (
          <div className="dk-cust-main" ref={detailRef}>
            <section className="card dk-cust-detail">
              <div className="dk-cust-banner" />
              <div className="dk-cust-id">
                <span className="dk-cust-av lg" style={{ background: colourOf(selected.key) }}>
                  {initialsOf(selected.name)}
                </span>
                <div className="dk-cust-who">
                  <h2>{selected.name}</h2>
                  <p className="small muted">
                    {[selected.phone, selected.email, selected.address].filter(Boolean).join(" · ")
                      || "No contact details yet"}
                  </p>
                </div>
                <div className="dk-cust-actions">
                  {ace && <Button size="sm" icon={ArrowRight} onClick={() => navigate(`/admin/customer/${selected.id}`)}>Open customer</Button>}
                  <Button size="sm" variant="secondary" icon={Phone} busy={busy}
                    onClick={() => callBack(selected)}>
                    Add call back
                  </Button>
                  <Button size="sm" variant="primary" icon={Plus} onClick={() => navigate("/admin/invoices")}>
                    New invoice
                  </Button>
                  <Button size="sm" variant="danger" icon={Trash2} busy={busy}
                    onClick={async () => { if (await addCall(() => deleteCustomer(selected))) { setPicked(null); refresh(); } }}>
                    Delete customer
                  </Button>
                </div>
              </div>
              <div className="dk-cust-figs">
                <div className="dk-cust-fig"><span>Cars</span><b>{selected.cars.length}</b></div>
                <div className="dk-cust-fig"><span>Spent</span><b>{money(selected.spent)}</b></div>
                <div className={`dk-cust-fig ${Number(selected.owed) > 0 ? "red" : ""}`}>
                  <span>Owed</span><b>{money(selected.owed)}</b>
                </div>
                <div className={`dk-cust-fig ${soon ? "orange" : ""}`}>
                  <span>Next MOT</span><b>{selected.next_mot ? shortDate(selected.next_mot) : "None"}</b>
                </div>
              </div>
            </section>

            <section className="card dk-cust-block">
              <h3>Cars</h3>
              {selected.cars.length === 0 ? (
                <p className="muted">No cars yet.</p>
              ) : (
                <ul className="dk-cust-rows">
                  {selected.cars.map((car) => {
                    const d = daysUntil(car.mot_expiry);
                    const motClass = d === null ? "" : d < 0 ? "dk-cust-late" : d <= 30 ? "dk-cust-soon" : "";
                    const sub = [
                      car.sale_date && `Sold ${shortDate(car.sale_date)}`,
                      car.mot_expiry && `MOT ${shortDate(car.mot_expiry)}`,
                    ].filter(Boolean);
                    return (
                      <li key={car.car_id}>
                        <a className="dk-cust-row" href={`/admin/car/${car.car_id}`}
                          onClick={go(`/admin/car/${car.car_id}`)}>
                          <span className="dk-cust-plate">{car.reg}</span>
                          <span className="dk-cust-row-text">
                            <b>{car.make_model}</b>
                            <span className={`small ${motClass || "muted"}`}>{sub.join(" · ") || "No dates yet"}</span>
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="card dk-cust-block">
              <h3>Invoices</h3>
              {selected.invoices.length === 0 ? (
                <Empty icon={FileText} title="No invoices yet">
                  Invoices for this customer will show here.
                </Empty>
              ) : (
                <ul className="dk-cust-rows">
                  {selected.invoices.map((inv) => {
                    const st = invoiceStatus(inv);
                    return (
                      <li key={inv.id}>
                        <a className="dk-cust-row" href="/admin/invoices" onClick={go("/admin/invoices")}>
                          <span className="dk-cust-row-text">
                            <b>{inv.invoice_no}</b>
                            <span className="small muted">{shortDate(inv.invoice_date)}</span>
                          </span>
                          <span className="dk-cust-money">{money(inv.total)}</span>
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="dk-cust">
      <style>{CSS}</style>
      <style>{AFT_CSS}</style>
      <div className="dk-cust-head">
        <span className="dk-cust-chip"><Users size={22} aria-hidden="true" /></span>
        <div>
          <h1>Customers</h1>
          <p className="muted">Everyone you have sold to or spoken to, and who to ring back.</p>
        </div>
      </div>
      {body}
      <div className="dk-cust-calls"><CallBacksPanel /></div>
    </div>
  );
}
