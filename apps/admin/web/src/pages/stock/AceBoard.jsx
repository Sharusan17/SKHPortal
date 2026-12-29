import { Car } from "lucide-react";
import { Badge, Empty } from "../../components/ui.jsx";
import { money, ukDate } from "../../format.js";
import { photoUrl } from "./CarPhotos.jsx";
import { ListingChips } from "./ListingChips.jsx";
import { SoldBadge } from "./StockBoard.jsx";
import { BOARD_COLUMNS, columnOf } from "./stockShared.js";
import "../../ace/stock.css";

const cost = (c) => Number(c.paid ?? c.purchase_price) || 0;

// Where the stock money sits: one bar, split by stage. Adds up to "Stock at cost".
export function AceStockBar({ cars }) {
  const stages = BOARD_COLUMNS.filter((c) => c.key !== "sold").map((col) => ({
    ...col, total: cars.filter((c) => !c.sale_date && columnOf(c.stage) === col.key).reduce((s, c) => s + cost(c), 0),
  })).filter((s) => s.total > 0);
  if (!stages.length) return null;
  return (
    <div className="ace-stk-bar" role="group" aria-label="Stock at cost by stage">
      {stages.map((s) => (
        <div key={s.key} className={`is-${s.key}`} style={{ flexGrow: s.total }}>
          <b>{s.label}</b><span>{money(s.total)}</span>
        </div>
      ))}
    </div>
  );
}

function CarRow({ car, stat, onOpen }) {
  const sold = !!car.sale_date;
  return (
    <button type="button" className="ace-stk-car" onClick={() => onOpen(car.id)} aria-label={`Open ${car.reg || "car"}`}>
      {car.photo_id
        ? <img className="ace-stk-pic" src={photoUrl(car.photo_id)} alt="" loading="lazy" />
        : <span className="ace-stk-pic is-empty" aria-hidden="true"><Car size={24} /></span>}
      <span className="ace-stk-text">
        <b className="ace-stk-name">{car.make_model || "No make or model yet"}</b>
        <span className="ace-stk-sub"><strong>{car.reg || "No reg"}</strong> · {car.stock_no}</span>
        <span className="ace-stk-line">
          <b>{money(car.bought_for ?? car.purchase_price) || "No price"}</b>
          {sold && <span>{`Sold ${ukDate(car.sale_date)}`}</span>}
        </span>
        <span className="ace-stk-sub">
          {sold ? car.invoice && `Invoice ${car.invoice.invoice_no}`
            : <><span className={car.days_in_stock > 30 ? "is-long" : ""}>{`${car.days_in_stock ?? 0} days in stock`}</span>{` · ${car.days_in_stage ?? 0} in stage`}</>}
        </span>
        <span className="ace-stk-tags">
          {sold ? <SoldBadge car={car} /> : !car.bill_paid && <Badge tone="orange">Bill unpaid</Badge>}
          {car.scheme === "Margin" && car.documents === 0 && <Badge tone="red">No purchase invoice</Badge>}
          {car.on_website && (car.show_sold ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="green">On website</Badge>)}
        </span>
        {stat && <ListingChips stat={stat} />}
      </span>
    </button>
  );
}

// ACE's board: a card per stage, each car as a photo row.
export default function AceBoard({ cars, stats = {}, onOpen }) {
  if (cars.length === 0) return <section className="card"><Empty title="No cars match">Try a different search, or add a car.</Empty></section>;
  return (
    <div className="ace-stk-board">
      {BOARD_COLUMNS.map((col) => {
        const items = cars.filter((c) => columnOf(c.stage) === col.key);
        return (
          <section key={col.key} className="ace-stk-col">
            <header><h3>{col.label}</h3><b>{items.length}</b></header>
            {items.length === 0 && <p className="ace-stk-none">Nothing here.</p>}
            {items.map((c) => <CarRow key={c.id} car={c} stat={stats[c.id]} onOpen={onOpen} />)}
          </section>
        );
      })}
    </div>
  );
}
