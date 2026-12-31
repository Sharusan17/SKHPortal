import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Calculator, CheckCircle2, FileText, Link2, Paperclip, Pencil, Receipt, Save, Trash2, X } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Badge, Button, Card, Field, IconButton, Input, MoneyInput, Segmented, Select, Tabs, Textarea,
  Toggle, useAction, useLoad, useToast,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { money, plural, shortCategory, todayIso, ukDate } from "../../format.js";
import { dateOnly, numOrNull, STATUS_OPTIONS } from "./stockShared.js";
import { navigate } from "../../router.js";
import Valuation, { ValueFlag } from "../../components/Valuation.jsx";
import { detailRows, Flags, HistoryCheck, LookupCost, PaidButton, useSaved, VehicleDetails } from "../../components/VehicleData.jsx";
import CarPhotos, { photoUrl } from "./CarPhotos.jsx";
import CarListing from "./CarListing.jsx";
import MakeModel from "../../components/MakeModel.jsx";
import { BillTotal, useVatEntry, VatSwitch } from "../../components/VatEntry.jsx";
import VatMissing from "../../components/VatMissing.jsx";
import CarHistory, { useHistory } from "../../components/CarHistory.jsx";
import DisplayAsSold from "../dealer/DisplayAsSold.jsx";
import CarOverview, { CarPrice, EditMenu, HistoryDrawer, ReservedBar } from "../dealer/CarOverview.jsx";

const TABS = [
  { id: "purchase", label: "Purchase" },
  { id: "vehicle", label: "Vehicle" },
  { id: "costs", label: "Costs" },
  { id: "photos", label: "Photos" },
  { id: "website", label: "Website" },
  { id: "documents", label: "Documents" },
  { id: "sale", label: "Sale" },
];
const OVERVIEW = { id: "overview", label: "Overview" }; // ACE's car page opens on it
const DOC_KINDS = ["Purchase invoice", "Auction bill", "Repair receipt", "Other"];
const FEE_VAT_HINT = "No VAT on the fee (auctioneers' scheme): it counts towards the margin. "
  + "VAT shown: it's reclaimed in Box 4.";
const ASSURED_HINT = "Assured charges are a cost of the car. Any VAT shown on them is reclaimed in Box 4.";
const PURCHASE_KEYS = ["auction_house", "purchase_date", "scheme", "purchase_price", "purchase_vat",
  "buyer_fee", "buyer_fee_vat", "assured_charge", "assured_charge_vat", "purchase_invoice_no", "seller_name",
  "purchase_paid_on"];
const VEHICLE_KEYS = ["reg", "make_model", "colour", "first_reg", "mileage", "notes"];
const NUMBER_KEYS = ["purchase_price", "purchase_vat", "buyer_fee", "buyer_fee_vat", "assured_charge",
  "assured_charge_vat"];
const VAT_ROWS = {
  price: { amount: "purchase_price", vat: "purchase_vat" },
  fee: { amount: "buyer_fee", vat: "buyer_fee_vat" },
  charge: { amount: "assured_charge", vat: "assured_charge_vat", always: true },
};
const DATE_KEYS = ["purchase_date", "purchase_paid_on", "first_reg"];

const str = (v) => (v === null || v === undefined ? "" : String(v));

function formFrom(c) {
  return {
    reg: str(c.reg), make_model: str(c.make_model), scheme: c.scheme || "Margin",
    purchase_date: dateOnly(c.purchase_date), purchase_price: str(c.purchase_price), purchase_vat: str(c.purchase_vat),
    auction_house: str(c.auction_house), buyer_fee: str(c.buyer_fee),
    buyer_fee_vat: str(c.buyer_fee_vat) || "0.00", assured_charge: str(c.assured_charge),
    assured_charge_vat: str(c.assured_charge_vat) || "0.00", purchase_invoice_no: str(c.purchase_invoice_no),
    seller_name: str(c.seller_name), purchase_paid_on: dateOnly(c.purchase_paid_on),
    colour: str(c.colour), first_reg: dateOnly(c.first_reg), mileage: str(c.mileage),
    notes: str(c.notes),
  };
}

// Builds the PATCH body for the given keys: blanks become null, numbers and dates are typed.
function payload(form, keys) {
  const out = {};
  for (const k of keys) {
    const v = form[k];
    if (NUMBER_KEYS.includes(k)) out[k] = numOrNull(v);
    else if (DATE_KEYS.includes(k)) out[k] = v || null;
    else if (k === "scheme") out[k] = v;
    else out[k] = str(v).trim() || null;
  }
  return out;
}

const STAGE_TONE = { completed: "green", sold: "blue" };

// The head and columns of a car's page. A display-as-sold car's page uses them too.
export const CAR_PAGE_CSS = `
  .car-page { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 20px; align-items: start; }
  .car-page.is-overview { grid-template-columns: minmax(0, 1fr); }
  @media (max-width: 1000px) { .car-page { grid-template-columns: minmax(0, 1fr); } }
  .car-hero { padding: 0; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; cursor: pointer;
    width: 168px; aspect-ratio: 4 / 3; flex: none; background: var(--panel-2); }
  .car-hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
  @media (max-width: 600px) { .car-hero { width: 104px; } }
`;

// Side drawer for one car (full width on a phone). Each section saves its own fields.
export default function CarPanel({ car, onClose, page = false }) {
  const { meta, refresh, site, version } = useApp();
  const today = meta.today || todayIso();
  const ace = page && site?.business === "ace";
  const firstTab = ace ? "overview" : "purchase";
  const extra = useLoad(() => (ace ? api.get(`/admin/api/dealer/cars/${car.id}`) : Promise.resolve(null)), [car.id, version, ace]);
  const schemes = meta.car_schemes;
  const [tab, setTabOnly] = useState(firstTab);
  const [startAt, setStartAt] = useState(null); // a box on the Website tab, picked in the Edit vehicle menu
  const [editing, setEditing] = useState(false);
  const setTab = (id, at) => { setStartAt(at ? { at } : null); setTabOnly(id); };
  const [form, setForm] = useState(() => formFrom(car));
  const vat = useVatEntry(form, setForm, VAT_ROWS);
  const [stageTo, setStageTo] = useState(car.status || "bought");
  const [save, saving] = useAction();
  const history = useHistory(car.id).data; // its MOTs, services and road tax
  const [showHistory, setShowHistory] = useState(false);
  const [asSold, setAsSold] = useState(false); // swapping it for a display-only car: everything else goes

  // A different car: reset the form and the tab. The same car reloading keeps what is typed.
  useEffect(() => {
    setForm(formFrom(car));
    vat.reset(formFrom(car));
    setStageTo(car.status || "bought");
    setTab(firstTab);
    setAsSold(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car.id]);

  useEffect(() => {
    if (page) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, page]);

  const put = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const inp = (k) => ({ value: form[k] ?? "", onChange: (e) => put(k)(e.target.value) });

  const saveFields = async (keys, extra = {}) => {
    const res = await save(() => api.patch(`/admin/api/cars/${car.id}`, { ...payload(form, keys), ...extra }));
    if (res) refresh();
  };

  const savePurchase = () => saveFields(PURCHASE_KEYS, form.scheme === "Standard" ? {} : { purchase_vat: null });
  const saveVehicle = () => saveFields(VEHICLE_KEYS);

  const moveStage = async () => {
    const res = await save(() => api.patch(`/admin/api/cars/${car.id}`, { status: stageTo }));
    if (res) refresh();
  };

  const forSale = async () => {
    if (await save(() => api.post(`/admin/api/dealer/listings/${car.id}/show-as-sold`, { on: false }))) refresh();
  };

  const stageTone = STAGE_TONE[car.stage] || "gray";

  const deleteCar = async () => {
    if (!window.confirm(`Delete ${car.reg || "this car"} from the stock book? This can't be undone.`)) return;
    const res = await save(() => api.put("/admin/api/cars", { rows: [], shown_ids: [car.id] }));
    if (res) { refresh(); onClose(); }
  };

  const sections = asSold ? (
    <Card title="Display as sold" icon={BadgeCheck}>
      <DisplayAsSold car={car} onClose={() => setAsSold(false)} onKept={() => { setAsSold(false); refresh(); }}
        onWebsite={() => { setAsSold(false); setTab("website"); }} />
    </Card>
  ) : (
    <>

        {ace && <ReservedBar extra={extra.data} onChanged={extra.reload} />}

        {!car.sale_date && history && (history.missing > 0 || !history.first_reg) && (ace || tab !== "documents") && (
          <Alert tone="warning" title={history.first_reg ? `${plural(history.missing, "MOT, service or tax record")} missing or out of date` : "MOT, services and tax: needs the first registered date"}>
            {history.first_reg ? "Make sure they're here and up to date." : "Add it on the Vehicle tab to see which years this car needs."}{" "}
            <Button size="sm" onClick={() => (!history.first_reg ? setTab("vehicle") : ace ? setShowHistory(true) : setTab("documents"))}>{history.first_reg ? "Add them" : "Add the date"}</Button>
          </Alert>
        )}
        {showHistory && <HistoryDrawer car={car} onClose={() => setShowHistory(false)} />}

        {!car.sale_date && (
          <div className="row" style={{ gap: 8 }}>
            <div style={{ width: 200, maxWidth: "100%" }}>
              <Select value={stageTo} onChange={setStageTo} aria-label="Move to stage"
                options={STATUS_OPTIONS.map((k) => ({ value: k, label: meta.car_stages[k] || k }))} />
            </div>
            <Button size="sm" busy={saving} disabled={stageTo === car.status} onClick={moveStage}>
              Move to this stage
            </Button>
            {(!ace || tab === "overview") && (car.show_sold
              ? <Button size="sm" icon={BadgeCheck} busy={saving} onClick={forSale}>Show as for sale</Button>
              : <Button size="sm" icon={BadgeCheck} onClick={() => setAsSold(true)}>Display as sold</Button>)}
          </div>
        )}

        {!car.sale_date && tab !== "vehicle" && <ValueFlag reg={car.reg} mileage={car.mileage} />}

        <Tabs tabs={ace ? [OVERVIEW, ...TABS] : TABS} value={tab} onChange={(id) => setTab(id)} />

        {ace && tab === "overview" && (
          <CarOverview car={car} load={extra} money={<CarSummary car={car} form={form} />} onTab={(id) => setTab(id)}
            history={history} onHistory={() => setShowHistory(true)} />
        )}

        {tab === "purchase" && (
          <Card>
            <div className="stack">
              {/* Two to a row: each amount sits beside its own VAT. */}
              <div className="grid-2">
                <Field label="Auction house"><Input {...inp("auction_house")} /></Field>
                <Field label="Bought from"><Input {...inp("seller_name")} /></Field>
                <Field label="Purchase date"><Input type="date" {...inp("purchase_date")} /></Field>
                <Field label="Scheme">
                  <Segmented ariaLabel="Scheme" options={schemes} value={form.scheme} onChange={vat.setScheme} />
                </Field>
              </div>
              <VatSwitch entry={vat} />
              <div className="grid-2">
                <Field label={form.scheme === "Standard" ? `Purchase price (${vat.label})` : "Purchase price"}>
                  <MoneyInput value={vat.box("price")} onChange={vat.setPrice("price")} />
                </Field>
                <Field label="Purchase VAT"
                  hint={form.scheme === "Standard" ? undefined : "Margin cars have no purchase VAT."}>
                  <MoneyInput value={form.scheme === "Standard" ? form.purchase_vat : "0"}
                    disabled={form.scheme !== "Standard"} onChange={vat.setVat("price")} />
                </Field>
                <Field label={`Buyer's fee (${vat.label})`}>
                  <MoneyInput value={vat.box("fee")} onChange={vat.setPrice("fee")} />
                </Field>
                <Field label="VAT shown on the Buyer's fee">
                  <MoneyInput value={form.buyer_fee_vat} onChange={vat.setVat("fee")} />
                </Field>
              </div>
              <p className="small muted" style={{ marginTop: -6 }}>{FEE_VAT_HINT}</p>
              <div className="grid-2">
                <Field label={`Assured charges (${vat.label})`}>
                  <MoneyInput value={vat.box("charge")} onChange={vat.setPrice("charge")} />
                </Field>
                <Field label="VAT shown on the Assured charges">
                  <MoneyInput value={form.assured_charge_vat} onChange={vat.setVat("charge")} />
                </Field>
              </div>
              <p className="small muted" style={{ marginTop: -6 }}>{ASSURED_HINT}</p>
              <BillTotal entry={vat} />
              <VatMissing rows={[
                { name: "Purchase price", amount: form.purchase_price, vat: form.scheme === "Standard" ? form.purchase_vat : 0, set: put("purchase_price") },
                { name: "Buyer's fee", amount: form.buyer_fee, vat: form.buyer_fee_vat, set: put("buyer_fee") },
                { name: "Assured charges", amount: form.assured_charge, vat: form.assured_charge_vat, set: put("assured_charge") },
              ]} />
              <div className="grid-2">
                <Field label="Purchase invoice no"><Input {...inp("purchase_invoice_no")} /></Field>
                <Field label="Bill paid on"
                  hint={car.purchase_payments?.length && !car.purchase_paid_on
                    ? "Paid by the linked bank payment below." : "For a bill paid in cash or outside the bank."}>
                  <Input type="date" {...inp("purchase_paid_on")} />
                </Field>
              </div>
              <PurchasePayment car={car} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <Button variant="primary" icon={Save} busy={saving} onClick={savePurchase}>Save purchase</Button>
              </div>
            </div>
          </Card>
        )}

        {tab === "vehicle" && (
          <Card>
            <div className="stack">
              <div className="grid-2">
                <Field label="Reg"><Input {...inp("reg")} /></Field>
                <MakeModel value={form.make_model} onChange={put("make_model")} />
                <Field label="Colour"><Input {...inp("colour")} /></Field>
                <Field label="First registered"><Input type="date" {...inp("first_reg")} /></Field>
                <Field label="Mileage"><Input inputMode="numeric" {...inp("mileage")} /></Field>
              </div>
              <Field label="Notes">
                <Textarea {...inp("notes")} />
              </Field>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <Button variant="primary" icon={Save} busy={saving} onClick={saveVehicle}>Save vehicle</Button>
              </div>
            </div>
          </Card>
        )}

        {tab === "vehicle" && <VehicleCheck car={car} />}
        {tab === "vehicle" && meta.lookups?.vdg && (
          <Card title="Finance, write-off, stolen and mileage"><HistoryCheck reg={form.reg || car.reg} /></Card>
        )}
        {tab === "vehicle" && meta.lookups?.vdg && (
          <Card title="Valuation"><Valuation reg={form.reg || car.reg} mileage={form.mileage || car.mileage} /></Card>
        )}
        {tab === "costs" && <CostsSection car={car} />}
        {tab === "photos" && <CarPhotos key={car.id} car={car} />}
        {tab === "website" && <CarListing car={car} onPhotos={() => setTab("photos")} startAt={startAt} />}
        {tab === "documents" && <DocumentsSection car={car} />}
        {tab === "sale" && <SaleSection car={car} today={today} />}
    </>
  );

  if (page) {
    return (
      <div className="stack">
        <div className="page-head">
          <div style={{ minWidth: 0, display: "flex", gap: 16, alignItems: "flex-end" }}>
          {car.photo_id && (
            <button type="button" className="car-hero" onClick={() => setTab("photos")} aria-label="Open photos">
              <img src={photoUrl(car.photo_id, "full")} alt={`${car.reg || "Car"} main photo`} />
            </button>
          )}
          <div style={{ minWidth: 0 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ marginLeft: -10 }}>
              <ArrowLeft size={16} /> <span>Stock Book</span>
            </button>
            <h1 style={{ marginTop: 4 }}>{car.reg || "No reg yet"}</h1>
            <div className="row" style={{ gap: 8, marginTop: 6 }}>
              <span className="muted">{car.make_model || "No make or model yet"} · {car.stock_no}</span>
              <Badge tone={stageTone}>{car.stage_label}</Badge>
              {car.on_website && (car.show_sold ? <Badge tone="blue">Shown as sold on website</Badge> : <Badge tone="green">Live on website</Badge>)}
              {!car.sale_date && !car.bill_paid && <Badge tone="orange">Bill unpaid</Badge>}
              {ace && extra.data?.reservation && <Badge tone="orange">Reserved</Badge>}
            </div>
          </div>
          </div>
          {ace && <CarPrice car={car} extra={extra.data} />}
          {!asSold && (ace || !car.invoice) && (
            <div className="page-actions">
              {ace && <Button icon={Pencil} onClick={() => setEditing(true)}>Edit vehicle</Button>}
              {!car.invoice && <Button variant="danger" icon={Trash2} busy={saving} onClick={deleteCar}>Delete car</Button>}
            </div>
          )}
          {editing && <EditMenu onClose={() => setEditing(false)} onPick={(id, at) => { setEditing(false); setTab(id, at); }} />}
        </div>
        <div className={`car-page ${tab === "overview" || asSold ? "is-overview" : ""}`}>
          <div className="stack" style={{ minWidth: 0 }}>{sections}</div>
          {tab !== "overview" && !asSold && <CarSummary car={car} form={form} />}
        </div>
        <style>{CAR_PAGE_CSS}</style>
      </div>
    );
  }

  return (
    <div style={overlay} onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={`${car.reg || "Car"} details`} style={drawer}
        onClick={(e) => e.stopPropagation()}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          {car.photo_id && (
            <img src={photoUrl(car.photo_id)} alt="" onClick={() => setTab("photos")}
              style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 10, flex: "none", cursor: "pointer" }} />
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: 22 }}>{car.reg || "No reg yet"}</h2>
            <div className="small muted">{car.make_model || "No make or model yet"} · {car.stock_no}</div>
            <div className="row" style={{ marginTop: 8, gap: 8 }}>
              <Badge tone={stageTone}>{car.stage_label}</Badge>
              {car.on_website && (car.show_sold ? <Badge tone="blue">Shown as sold on website</Badge> : <Badge tone="green">Live on website</Badge>)}
              {car.days_in_stock != null && <span className="small muted">{car.days_in_stock} days in stock</span>}
            </div>
          </div>
          <IconButton icon={X} label="Close car details" onClick={onClose} />
        </header>
        {sections}
      </aside>
    </div>
  );
}

// Facts for the car from its reg: tax and MOT dates, fuel, engine and the mileage at every MOT.
// From Vehicle Data Global (paid) when its key is set, otherwise the free DVLA and DVSA.
function VehicleCheck({ car }) {
  const { meta, refresh } = useApp();
  const [run, busy] = useAction();
  const [found, setFound] = useState(null); // the reply to the check just run
  useEffect(() => { setFound(null); }, [car.id, car.reg]);
  const paid = !!meta.lookups?.vdg;
  const already = useSaved(car.reg, "");
  const enabled = paid || (meta.lookups && (meta.lookups.dvla || meta.lookups.mot));
  const history = car.mileage_history || [];
  const drops = [];
  history.reduce((last, t) => {
    if (t.miles == null) return last;
    if (last && t.miles < last.miles) drops.push(`${last.miles.toLocaleString("en-GB")} on ${ukDate(last.date)} → ${t.miles.toLocaleString("en-GB")} on ${ukDate(t.date)}`);
    return t;
  }, null);
  const check = async (how) => { // "only=mot": just today's MOT; "again=true": pay for all of it again
    const res = await run(() => api.post(`/admin/api/cars/${car.id}/check${how ? `?${how}` : ""}`));
    if (res) {
      setFound(res.result || null);
      refresh();
    }
  };
  const saveDetails = async () => {
    const res = await run(() => api.put(`/admin/api/cars/${car.id}/vehicle-details`, found.details));
    if (res) refresh();
  };
  const saved = car.vehicle_details || {};
  const fresh = found && !found.plate_retained && detailRows(found.details).length > 0 ? found.details : null;
  const unsaved = fresh && Object.keys({ ...fresh, ...saved }).some((k) => fresh[k] !== saved[k]);
  const known = !!car.checked_at && detailRows(saved).length > 0; // the details don't change, only the MOT does
  const advisories = found?.plate_retained ? null : found?.advisories;
  const facts = [
    ["Road tax due", car.tax_due ? ukDate(car.tax_due) : null],
    ["MOT expires", car.mot_expiry ? ukDate(car.mot_expiry) : null],
    ["Fuel", car.fuel_type],
    ["Engine", car.engine_cc && !fresh?.engine_cc && !saved.engine_cc ? `${car.engine_cc}cc` : null],
  ].filter(([, v]) => v);
  return (
    <Card title="Tax, MOT and mileage check" actions={enabled && !paid ? (
      <Button size="sm" busy={busy} onClick={() => check()} disabled={!car.reg}>
        {car.checked_at ? "Check again" : "Check the reg"}
      </Button>
    ) : null}>
      <div className="stack-sm">
        {!enabled && (
          <p className="small muted">
            Add your Vehicle Data Global key (VDG_API_KEY) to fill in the car's details, MOT and mileage history from the reg.
          </p>
        )}
        {enabled && !car.checked_at && <p className="small muted">Not checked yet.</p>}
        {car.checked_at && <p className="small muted">Last checked {ukDate(car.checked_at)}.</p>}
        {paid && (
          <div className="vd-head">
            {known && (
              <PaidButton variant="primary" cost="mot" busy={busy} disabled={!car.reg} onClick={() => check("only=mot")}>
                Update the MOT
              </PaidButton>
            )}
            <PaidButton variant={known ? "secondary" : "primary"} cost="check" free={!car.checked_at && already.details?.pence === 0} busy={busy}
              disabled={!car.reg} onClick={() => check(car.checked_at ? "again=true" : "")}>
              {car.checked_at ? "Get all the details again" : "Check the reg"}
            </PaidButton>
            {known && <span className="small muted">The car's details are saved, so usually only the MOT needs updating.</span>}
          </div>
        )}
        {found?.warning && <Alert tone="warning">{found.warning}{found.plate_retained && " Nothing was saved."}</Alert>}
        {found?.errors?.length > 0 && <p className="small muted">{found.errors.join(" ")}</p>}
        {found && !found.plate_retained && <Flags flags={found.record_flags} />}
        {advisories?.length > 0 && (
          <Alert tone="info" title="Advisories at the last MOT">{advisories.join(" · ")}</Alert>
        )}
        {enabled && paid && !meta.lookups.dvla && (
          <p className="small muted">
            Road tax isn't included. <a href="https://www.gov.uk/check-vehicle-tax" target="_blank" rel="noreferrer">Check it free on GOV.UK</a>.
          </p>
        )}
        {facts.map(([label, v]) => <Line key={label} label={label} value={v} />)}
        {unsaved ? (
          <div className="stack-sm">
            <b>Details found, not saved yet</b>
            <VehicleDetails details={fresh} />
            <div className="row"><Button size="sm" icon={Save} busy={busy} onClick={saveDetails}>Save these details</Button></div>
          </div>
        ) : <VehicleDetails details={saved} />}
        {found && <LookupCost billing={found.billing} />}
        {drops.length > 0 && (
          <Alert tone="warning" title="Mileage went down between MOTs">
            {drops.join("; ")}. The mileage may have been altered or a reading mistyped; check before selling.
          </Alert>
        )}
        {history.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>MOT date</th><th>Result</th><th className="r">Mileage</th></tr></thead>
              <tbody>
                {[...history].reverse().map((t) => (
                  <tr key={t.date + t.result}>
                    <td>{ukDate(t.date)}</td>
                    <td><Badge tone={/pass/i.test(t.result) ? "green" : "red"}>{/pass/i.test(t.result) ? "Pass" : "Fail"}</Badge></td>
                    <td className="r">{t.miles != null ? t.miles.toLocaleString("en-GB") : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

// The money for one car at a glance, beside its details on the car page.
// The money for one car at a glance. It follows the Purchase tab as you type, so the figures
// change before saving; "Not saved" shows until Save purchase.
//   Total cost = Purchase + Expenses - VAT reclaimed; Profit before tax = Sold for - Total cost - VAT due
const num = (v) => Number(String(v ?? "").replace(/[£,\s]/g, "")) || 0;
const marginVat = (scheme, price, fee, feeVat, sale) => {
  if (scheme !== "Margin") return sale / 6;
  const margin = sale - price - (fee && !feeVat ? fee : 0); // a fee with no VAT joins the margin
  return margin > 0 ? margin / 6 : 0;
};

function CarSummary({ car, form }) {
  const f = form || {};
  const std = (f.scheme || car.scheme) === "Standard";
  const live = {
    price: num(f.purchase_price), fee: num(f.buyer_fee), feeVat: num(f.buyer_fee_vat),
    ac: num(f.assured_charge), acVat: num(f.assured_charge_vat), pVat: std ? num(f.purchase_vat) : 0,
  };
  const saved = {
    price: num(car.purchase_price), fee: num(car.buyer_fee), feeVat: num(car.buyer_fee_vat),
    ac: num(car.assured_charge), acVat: num(car.assured_charge_vat),
    pVat: car.scheme === "Standard" ? num(car.purchase_vat) : 0,
  };
  const changed = form && (Object.keys(live).some((k) => Math.abs(live[k] - saved[k]) > 0.004)
    || (f.scheme && f.scheme !== car.scheme));
  const hasPrice = String(f.purchase_price ?? car.purchase_price ?? "") !== "";

  const purchase = live.price + live.fee + live.ac;
  const purchaseVat = live.pVat + live.feeVat + live.acVat;
  const costs = car.costs || [];
  const expenses = costs.reduce((a, c) => a + Number(c.net) + Number(c.vat), 0);
  const expensesVat = costs.reduce((a, c) => a + Number(c.vat), 0);
  const reclaimed = purchaseVat + expensesVat;
  const sold = car.takings ?? car.sale_price;
  // VAT due follows the saved figure (it already allows for credit notes and the registration
  // date), moved by however much the typed purchase changes the margin.
  let vatDue = car.vat_due;
  if (vatDue != null && Number(vatDue) !== 0 && sold != null) {
    vatDue = Number(vatDue)
      + marginVat(f.scheme || car.scheme, live.price, live.fee, live.feeVat, Number(car.sale_price))
      - marginVat(car.scheme, saved.price, saved.fee, saved.feeVat, Number(car.sale_price));
  }
  const profit = sold != null && hasPrice
    ? Number(sold) - (purchase + expenses + Number(vatDue || 0) - reclaimed) : null;

  return (
    <Card title="Summary">
      <div className="stack-sm">
        {changed && <div className="unsaved-note">Not saved: showing what you've typed</div>}
        {hasPrice && <Line label={<>Purchase {purchaseVat > 0 && <span className="vat-tag">incl. VAT</span>}</>}
          value={money(purchase)} />}
        <Line label={<>Expenses {expensesVat > 0 && <span className="vat-tag">incl. VAT</span>}</>}
          value={money(expenses)} />
        <Line label="VAT reclaimed" value={reclaimed ? `-${money(reclaimed)}` : money(0)} />
        {hasPrice && (
          <div className="summary-subtotal">
            <Line label="Total cost" value={money(purchase + expenses - reclaimed)} strong />
          </div>
        )}
        {sold != null && <Line label="Sold for" value={money(sold)} />}
        {vatDue != null && sold != null && <Line label="VAT due on the sale" value={money(vatDue)} />}
        {profit != null && (
          <div className="summary-profit">
            <Line label="Profit before tax" value={money(profit)} strong tone={signTone(profit)} />
          </div>
        )}
        <Line label="Days in stock" value={car.days_in_stock ?? 0} />
        {car.invoice && <Line label={`Invoice ${car.invoice.invoice_no}`} value={car.invoice.status === "paid"
          ? "Paid" : `${money(car.invoice.outstanding)} to come`} />}
        {(car.credit_notes || []).map((n) => (
          <Line key={n.credit_no} label={`${n.credit_no} · ${n.kind_label} (invoice ${n.invoice_no})`}
            value={`-${money(n.amount)}`} />
        ))}
      </div>
    </Card>
  );
}

const overlay = {
  position: "fixed", inset: 0, background: "rgba(17, 17, 17, .32)", zIndex: 40,
  display: "flex", justifyContent: "flex-end",
};
const drawer = {
  width: "min(580px, 100%)", height: "100%", overflowY: "auto", background: "var(--bg)",
  padding: 20, display: "flex", flexDirection: "column", gap: 14, boxShadow: "var(--shadow-lg)",
};

// ---------------------------------------------------------------- costs

// Green for a positive amount, red for a negative one.
// A cost (money out) is red; a refund (money back) is green.
const amountColour = (v) => (Number(v) > 0 ? "var(--red)" : Number(v) < 0 ? "var(--green)" : undefined);

function CostsSection({ car }) {
  const { version, refresh, isAdmin } = useApp();
  // The bank list is for admins; users see the linked costs but can't link or unlink them.
  // Only fetched once the picker is opened: every bank line is the slowest thing on this page.
  const [picking, setPicking] = useState(false);
  const txns = useLoad(() => (isAdmin && picking ? api.get("/admin/api/transactions", { p: "all" }) : Promise.resolve([])),
    [version, isAdmin, picking]);
  const paper = useLoad(() => api.get(`/admin/api/cars/${car.id}/paperwork`), [car.id, version]);
  const [pick, setPick] = useState("");
  const [linkAct, linking] = useAction();
  const costs = car.costs || [];
  const available = (txns.data || [])
    .filter((t) => Number(t.amount) < 0 && t.car_id == null)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  // What was actually paid for each cost, VAT included (the VAT part still shows under it).
  const gross = (c) => Number(c.net) + Number(c.vat);
  const total = costs.reduce((a, c) => a + gross(c), 0);
  const receiptsFor = (txnId) => (paper.data?.receipts || []).filter((r) => r.txn_id === txnId);

  const link = async (txnId, carId) => {
    const res = await linkAct(() => api.post(`/admin/api/transactions/${txnId}/link`, { car_id: carId }));
    if (res) { setPick(""); refresh(); }
  };

  const pickOptions = [
    { value: "", label: txns.loading ? "Loading…" : available.length ? "Choose a bank payment…" : "No unlinked payments" },
    ...available.map((t) => ({
      value: String(t.id), label: `${ukDate(t.date)} · ${t.description} · ${money(-t.amount)}`,
    })),
  ];

  return (
    <div className="stack">
      <Card title="Linked costs" icon={Receipt}>
        <div className="stack">
          <p className="small muted" style={{ marginTop: -6 }}>
            Bank payments that are costs of this car. They count towards profit. Linking doesn't change the VAT on a line.
          </p>
          {costs.length === 0 && <p className="small muted">No costs linked yet.</p>}
          {costs.map((c) => (
            <div key={c.id} className="list-row" style={{ alignItems: "center" }}>
              <span className="list-text">
                <a className="list-title row-link" href={`/admin/expense/${c.id}`} title="Open this expense">{c.description}</a>
                <span className="list-sub">
                  {ukDate(c.date)} · {shortCategory(c.category)} · VAT {money(c.vat)}
                </span>
                {receiptsFor(c.id).length > 0 && (
                  <span className="row" style={{ gap: 6, marginTop: 4 }}>
                    {receiptsFor(c.id).map((r) => (
                      <a key={r.id} className="chip-link" href={`/admin/api/receipts/${r.id}/file`} target="_blank" rel="noreferrer">
                        <Paperclip size={12} />{r.filename}
                      </a>
                    ))}
                  </span>
                )}
              </span>
              <span className="list-value" style={{ color: amountColour(gross(c)), fontWeight: 600 }}>{money(gross(c))}</span>
              {isAdmin && (
                <IconButton icon={X} label={`Unlink ${c.description}`} disabled={linking}
                  onClick={() => link(c.id, null)} />
              )}
            </div>
          ))}
          {costs.length > 0 && (
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <span className="small muted">Total, incl. VAT</span>
              <strong style={{ color: amountColour(total) }}>{money(total)}</strong>
            </div>
          )}
        </div>
      </Card>

      {isAdmin && <Card title="Link a bank payment" icon={Link2}>
        {!picking ? (
          <Button icon={Link2} onClick={() => setPicking(true)}>Choose a bank payment to link</Button>
        ) : (
        <div className="stack-sm">
          {txns.error && <Alert tone="error">{txns.error.message}</Alert>}
          <div className="row" style={{ gap: 8, alignItems: "stretch" }}>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <Select value={pick} onChange={setPick} options={pickOptions} aria-label="Bank payment" />
            </div>
            <Button icon={CheckCircle2} disabled={!pick} busy={linking} onClick={() => link(Number(pick), car.id)}>
              Link
            </Button>
          </div>
          <p className="small muted">Money-out lines from any date that aren't linked to a car yet, newest first.</p>
        </div>
        )}
      </Card>}
    </div>
  );
}

// ---------------------------------------------------------------- documents

function DocumentsSection({ car }) {
  const { version, refresh } = useApp();
  const docs = useLoad(() => api.get(`/admin/api/cars/${car.id}/documents`), [car.id, version]);
  const [kind, setKind] = useState(DOC_KINDS[0]);
  const [dragOver, setDragOver] = useState(false);
  const [upload, uploading] = useAction();
  const [remove, removing] = useAction();
  const [rename, renaming] = useAction();
  const toast = useToast();

  const renameDoc = async (d) => {
    const name = window.prompt("New name for this document", d.filename);
    if (name === null || !name.trim() || name.trim() === d.filename) return;
    const res = await rename(() => api.patch(`/admin/api/documents/${d.id}`, { filename: name.trim() }));
    if (res) docs.reload();
  };

  const send = async (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    fd.append("kind", kind);
    const res = await upload(() => api.post(`/admin/api/cars/${car.id}/documents`, fd));
    if (res) { docs.reload(); refresh(); }
  };

  const drop = (e) => {
    e.preventDefault();
    setDragOver(false);
    send(e.dataTransfer.files);
  };

  const removeDoc = async (d) => {
    if (!window.confirm(`Delete ${d.filename}? This can't be undone.`)) return;
    const res = await remove(() => api.del(`/admin/api/documents/${d.id}`));
    if (res) { toast("success", "Document deleted."); docs.reload(); refresh(); }
  };

  const list = docs.data || [];

  return (
    <div className="stack">
    <Card title="MOT, services and tax"><CarHistory carId={car.id} sold={!!car.sale_date} /></Card>
    <Card title="Uploaded documents" icon={FileText}>
      <div className="stack">
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div style={{ width: 220, maxWidth: "100%" }}>
            <Field variant="line" label="Kind">
              <Select value={kind} onChange={setKind} options={DOC_KINDS} aria-label="Document kind" />
            </Field>
          </div>
        </div>
        <label className={`dropzone ${dragOver ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={drop}>
          <input type="file" multiple disabled={uploading}
            onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
          <FileText size={22} />
          <span>{uploading ? "Keeping the files…" : "Drop files here, or tap to choose"}</span>
        </label>

        {docs.error && <Alert tone="error">{docs.error.message}</Alert>}
        {docs.data && list.length === 0 && <p className="small muted">No documents kept for this car yet.</p>}
        {list.map((d) => (
          <div key={d.id} className="list-row" style={{ alignItems: "center" }}>
            <span className="list-icon"><FileText size={16} /></span>
            <span className="list-text">
              <span className="list-title">{d.filename}</span>
              <span className="list-sub">{d.kind}{d.year ? `, ${d.year}` : ""}</span>
            </span>
            <Button size="sm" onClick={() => window.open(`/admin/api/documents/${d.id}/file`, "_blank")}>Open</Button>
            <Button size="sm" busy={renaming} onClick={() => renameDoc(d)}>Rename</Button>
            <IconButton icon={Trash2} label={`Delete ${d.filename}`} disabled={removing} onClick={() => removeDoc(d)} />
          </div>
        ))}
        {list.length === 0 && docs.loading && <p className="small muted">Loading…</p>}
      </div>
    </Card>
    <Paperwork car={car} />
    </div>
  );
}

// Everything else on file for the car: its sales invoice, credit notes and the receipts on its
// linked costs (attached on the Bank or Expenses pages).
function Paperwork({ car }) {
  const { version } = useApp();
  const paper = useLoad(() => api.get(`/admin/api/cars/${car.id}/paperwork`), [car.id, version]);
  const p = paper.data;
  const open = (url) => window.open(url, "_blank");
  const rows = p ? [
    ...p.invoices.map((i) => ({
      key: `inv${i.id}`, icon: FileText, title: `Sales invoice ${i.invoice_no}${i.void ? " (void)" : ""}`,
      sub: i.invoice_date ? ukDate(i.invoice_date) : "Invoice", url: `/admin/api/invoices/${i.id}/pdf`,
    })),
    ...p.credit_notes.map((n) => ({
      key: `cn${n.id}`, icon: FileText, title: `Credit note ${n.credit_no}`,
      sub: `${n.kind_label} · invoice ${n.invoice_no}${n.credit_date ? ` · ${ukDate(n.credit_date)}` : ""}`,
      url: `/admin/api/credit-notes/${n.id}/pdf`,
    })),
    ...p.receipts.map((r) => ({
      key: `rc${r.id}`, icon: Paperclip, title: r.filename,
      sub: `Receipt · ${ukDate(r.date)} · ${r.description} · ${money(Math.abs(Number(r.amount)))}`,
      url: `/admin/api/receipts/${r.id}/file`,
    })),
  ] : [];
  return (
    <Card title="Invoices and receipts" icon={Receipt}>
      <div className="stack-sm">
        {paper.error && <Alert tone="error">{paper.error.message}</Alert>}
        {p && rows.length === 0 && (
          <p className="small muted">No invoices or receipts yet. Receipts attached to this car's costs show here too.</p>
        )}
        {rows.map((r) => (
          <div key={r.key} className="list-row" style={{ alignItems: "center" }}>
            <span className="list-icon"><r.icon size={16} /></span>
            <span className="list-text">
              <span className="list-title">{r.title}</span>
              <span className="list-sub">{r.sub}</span>
            </span>
            <Button size="sm" onClick={() => open(r.url)}>Open</Button>
          </div>
        ))}
        {!p && paper.loading && <p className="small muted">Loading…</p>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- sale

// tone: "in" green (money coming in, or a profit), "out" red (money going out, or a loss).
const TONE_COLOUR = { in: "var(--green)", out: "var(--red)" };
const signTone = (v) => (Number(v) > 0 ? "in" : Number(v) < 0 ? "out" : undefined);

function Line({ label, value, strong = false, tone }) {
  return (
    <div className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
      <span className={strong ? "" : "muted"}>{label}</span>
      <span className="num" style={{ fontWeight: strong ? 600 : undefined, color: TONE_COLOUR[tone] }}>{value}</span>
    </div>
  );
}

// The bank payment(s) that paid for the car. Matched automatically when the amount and date fit;
// pick one here when it wasn't, or to change it.
function PurchasePayment({ car }) {
  const { version, refresh, isAdmin } = useApp();
  const [editing, setEditing] = useState(false);
  // The bank list is admins-only, and only loaded once the box is opened to edit.
  const txns = useLoad(() => (editing && isAdmin ? api.get("/admin/api/transactions", { p: "all" }) : Promise.resolve(null)),
    [version, editing, isAdmin]);
  const [pick, setPick] = useState("");
  const [act, busy] = useAction();
  const linked = car.purchase_payments || [];
  const send = async (txnId, link) => {
    const res = await act(() => api.post(`/admin/api/cars/${car.id}/purchase-payment`, { txn_id: txnId, link }));
    if (res) { setPick(""); refresh(); }
  };
  // Money-out lines not tied to any car, closest in amount to what was paid first.
  const target = Number(car.paid) || 0;
  const options = (txns.data || [])
    .filter((t) => Number(t.amount) < 0 && !t.car_id)
    .sort((a, b) => Math.abs(-Number(a.amount) - target) - Math.abs(-Number(b.amount) - target))
    .map((t) => ({ value: String(t.id), label: `${ukDate(t.date)} · ${t.description} · ${money(-t.amount)}` }));

  if (!editing || !isAdmin) {
    // Users see what paid for the car but can't change it (bank payments are for admins).
    const Box = isAdmin ? "button" : "div";
    return (
      <Box {...(isAdmin ? { type: "button", onClick: () => setEditing(true), title: "Click to add or remove the bank payment" } : {})}
        className={`purchase-pay is-closed ${isAdmin ? "" : "read-only"}`}>
        <span className="row" style={{ justifyContent: "space-between", alignItems: "baseline", width: "100%" }}>
          <strong>Purchase payment</strong>
          {linked.length > 0 ? <Badge tone="green">Bill paid</Badge> : <Badge tone="orange">Not linked</Badge>}
        </span>
        {linked.length === 0 && (
          <span className="small muted">{isAdmin ? "No bank payment linked. Click to link one." : "No bank payment linked."}</span>
        )}
        {linked.map((t) => (
          <span key={t.id} className="row" style={{ justifyContent: "space-between", width: "100%", gap: 12 }}>
            <span className="list-text" style={{ textAlign: "left" }}>
              <span className="list-title">{t.description}</span>
              <span className="list-sub">{ukDate(t.date)}</span>
            </span>
            <strong className="num">{money(-t.amount)}</strong>
          </span>
        ))}
      </Box>
    );
  }

  return (
    <div className="purchase-pay">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <strong>Purchase payment</strong>
        <Button size="sm" onClick={() => setEditing(false)}>Done</Button>
      </div>
      {linked.map((t) => (
        <div key={t.id} className="list-row" style={{ alignItems: "center" }}>
          <span className="list-text">
            <span className="list-title">{t.description}</span>
            <span className="list-sub">{ukDate(t.date)}</span>
          </span>
          <span className="list-value">{money(-t.amount)}</span>
          <Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={() => send(t.id, false)}>Remove</Button>
        </div>
      ))}
      <div className="row" style={{ gap: 8, alignItems: "stretch" }}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <Select value={pick} onChange={setPick} aria-label="Bank payment for the purchase"
            options={[{ value: "", label: txns.loading ? "Loading…" : linked.length ? "Add another bank payment…" : "Link the bank payment…" }, ...options]} />
        </div>
        <Button icon={Link2} disabled={!pick} busy={busy} onClick={() => send(Number(pick), true)}>Add</Button>
      </div>
    </div>
  );
}

function SaleSection({ car, today }) {
  const [showForm, setShowForm] = useState(false);
  if (car.sale_date) return <SoldSummary car={car} />;
  return (
    <Card>
      <div className="stack">
        <p className="small muted">Most sales go through an invoice, which tracks the payment too.</p>
        <div className="row">
          <Button variant="primary" icon={FileText} onClick={() => { navigate(`/admin/invoices?car=${car.id}`); }}>
            Create Invoice
          </Button>
          <Button icon={Calculator} onClick={() => setShowForm((s) => !s)}>
            {showForm ? "Hide sale form" : "Record sale without an invoice"}
          </Button>
        </div>
        {showForm && <RecordSaleForm car={car} today={today} onDone={() => setShowForm(false)} />}
      </div>
    </Card>
  );
}

function SoldSummary({ car }) {
  const inv = car.invoice;
  const invTone = !inv ? "gray" : inv.status === "paid" ? "green" : inv.status === "part_paid" ? "orange" : "gray";
  const invText = !inv ? "" : inv.status === "paid" ? "Paid" : inv.status === "part_paid" ? "Part paid" : "Unpaid";
  return (
    <div className="stack">
      <Card>
        <Line label="Sold on" value={ukDate(car.sale_date)} />
        <Line label="Sale price" value={money(car.sale_price)} />
        <Line label="Sold to" value={car.buyer_name || "Not recorded"} />
        {car.px_allowance ? <Line label="Part-ex allowance" value={money(car.px_allowance)} /> : null}
        <div className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
          <span className="muted">Invoice</span>
          <span className="row" style={{ gap: 8 }}>
            <span>{inv ? inv.invoice_no : car.sales_invoice_no || "None"}</span>
            {inv && <Badge tone={invTone}>{invText}</Badge>}
          </span>
        </div>
        {inv && <Line label="Outstanding" value={money(inv.outstanding)} />}
        <div className="row" style={{ marginTop: 10 }}>
          <Button icon={FileText} onClick={() => { navigate("/admin/invoices"); }}>Open invoices</Button>
        </div>
      </Card>
      <div className="panel tone-sand">
        <div className="panel-head"><h3>Profit</h3></div>
        <Line label="Sale price" value={money(car.sale_price)} />
        <Line label="less VAT due" value={money(car.vat_due) || "None"} />
        <Line label="less bought for" value={money(car.bought_for) || "Not recorded"} />
        <Line label="less costs" value={money(car.costs_net)} />
        <div style={{ borderTop: "1px solid var(--border-strong)", marginTop: 6 }}>
          <Line label="Profit ex VAT" value={car.profit != null ? money(car.profit) : "Needs a purchase price"} strong
            tone={car.profit != null ? signTone(car.profit) : undefined} />
        </div>
      </div>
    </div>
  );
}

// Record a sale without an invoice, with optional part-exchange. Sent to the car's sale endpoint.
function RecordSaleForm({ car, today, onDone }) {
  const { refresh } = useApp();
  const [saleDate, setSaleDate] = useState(today);
  const [salePrice, setSalePrice] = useState("");
  const [pxOn, setPxOn] = useState(false);
  const [pxAllow, setPxAllow] = useState("");
  const [pxReg, setPxReg] = useState("");
  const [pxModel, setPxModel] = useState("");
  const [preview, setPreview] = useState(null);
  const [recordAct, busy] = useAction();

  const priceNum = Number(salePrice) || 0;
  const allowance = pxOn ? Number(pxAllow) || 0 : 0;

  // Live sale preview, debounced; a stale response is ignored once the inputs change.
  useEffect(() => {
    setPreview(null);
    if (!(priceNum > 0)) return undefined;
    let live = true;
    const t = setTimeout(() => {
      api.post("/admin/api/sale-preview", { car_id: car.id, sale_price: priceNum })
        .then((p) => live && setPreview(p))
        .catch(() => live && setPreview(null));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [car.id, priceNum]);

  const pxCaption = allowance > 0 && allowance <= priceNum
    ? `Customer pays ${money(priceNum - allowance)} in money. ${pxReg.trim().toUpperCase() || "The part-ex car"} `
      + `goes into stock as a margin purchase at ${money(allowance)}.`
    : null;

  const previewText = preview ? [
    preview.margin != null ? `Margin ${money(preview.margin)}` : null,
    `VAT due ${money(preview.vat)}`,
    preview.profit != null ? `profit ex VAT ${money(preview.profit)}` : null,
  ].filter(Boolean).join(" · ") : null;

  const record = async () => {
    const res = await recordAct(() => api.post(`/admin/api/cars/${car.id}/sale`, {
      sale_date: saleDate, sale_price: priceNum,
      px_allowance: allowance > 0 ? allowance : null,
      px_reg: pxOn ? pxReg.trim() : "", px_make_model: pxOn ? pxModel.trim() : "",
    }));
    if (res) { refresh(); onDone(); }
  };

  return (
    <div className="stack">
      <div className="grid-2">
        <Field variant="line" label="Sale date">
          <Input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} />
        </Field>
        <Field variant="line" label="Sale price" hint="The full price agreed, including any part-exchange.">
          <MoneyInput value={salePrice} onChange={setSalePrice} />
        </Field>
      </div>
      <Toggle checked={pxOn} onChange={setPxOn} label="Part-exchange taken" />
      {pxOn && (
        <>
          <div className="grid-3">
            <Field variant="line" label="Part-ex allowance">
              <MoneyInput value={pxAllow} onChange={setPxAllow} />
            </Field>
            <Field variant="line" label="Part-ex reg">
              <Input value={pxReg} onChange={(e) => setPxReg(e.target.value)} />
            </Field>
            <Field variant="line" label="Part-ex make / model">
              <Input value={pxModel} onChange={(e) => setPxModel(e.target.value)} />
            </Field>
          </div>
          {pxCaption && <p className="small muted">{pxCaption}</p>}
        </>
      )}
      {previewText && (
        <div className="stack-sm">
          <Alert tone="info">{previewText}</Alert>
          {preview.margin != null && preview.margin <= 0 && (
            <p className="small muted">Sold at a loss, so no VAT is due on this car.</p>
          )}
        </div>
      )}
      <div className="row">
        <Button variant="primary" icon={CheckCircle2} busy={busy}
          disabled={!(priceNum > 0) || !saleDate} onClick={record}>
          Record sale
        </Button>
      </div>
    </div>
  );
}
