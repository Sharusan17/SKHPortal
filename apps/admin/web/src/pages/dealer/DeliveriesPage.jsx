import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Car, Truck } from "lucide-react";
import { Alert, Badge, Empty, StatCard, useLoad, useToast } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { money, shortDate, todayIso } from "../../format.js";
import { photoUrl } from "../stock/CarPhotos.jsx";
import "../../ace/deliveries.css";

const GREEN = "#15803D";
const DELIVERIES_URL = "/admin/api/dealer/deliveries";
const LAST_STEP = 5;

const ringPct = (step) => Math.round((step / LAST_STEP) * 100);

// Late = handover date already passed and not yet handed over. Recomputed here so a card moved or
// re-dated on screen updates straight away, before the next reload.
const isLate = (c) => !!c.handover_date && c.handover_date.slice(0, 10) < todayIso() && c.step < LAST_STEP;

const byHandover = (a, b) =>
  (a.handover_date || "").localeCompare(b.handover_date || "") || (a.reg || "").localeCompare(b.reg || "");

export default function DeliveriesPage() {
  const { version, site } = useApp();
  const toast = useToast();
  const { data, error, loading } = useLoad(() => api.get(DELIVERIES_URL), [version]);
  const [cars, setCars] = useState([]);
  const [steps, setSteps] = useState([]);

  // Keep a local copy so moves and date changes show at once (optimistic), then reverted on failure.
  useEffect(() => {
    if (data) {
      setCars(data.cars || []);
      setSteps(data.steps || []);
    }
  }, [data]);

  const patch = (carId, fields) => api.patch(`${DELIVERIES_URL}/${carId}`, fields);

  const changeCar = (carId, fields) =>
    setCars((list) => list.map((c) => (c.car_id === carId ? { ...c, ...fields } : c)));

  // Moves a card to step `to`. Reverts that one step if the save fails.
  const moveTo = async (car, to) => {
    const was = car.step;
    changeCar(car.car_id, { step: to });
    try {
      await patch(car.car_id, { step: to });
    } catch (e) {
      changeCar(car.car_id, { step: was });
      toast("error", e.message);
    }
  };

  const setHandover = async (car, value) => {
    if (!value || value === (car.handover_date || "").slice(0, 10)) return;
    const was = car.handover_date;
    changeCar(car.car_id, { handover_date: value });
    try {
      await patch(car.car_id, { handover_date: value });
    } catch (e) {
      changeCar(car.car_id, { handover_date: was });
      toast("error", e.message);
    }
  };

  if (error) {
    return (
      <>
        <Header lateCount={0} loaded={false} />
        <Alert tone="error" title="Could not load deliveries">{error.message}</Alert>
        <Style />
      </>
    );
  }

  const ready = data !== undefined;
  const lateCount = cars.filter(isLate).length;
  const ace = site?.business === "ace";

  return (
    <>
      <Header lateCount={lateCount} loaded={ready} />

      {!ready && loading && <p className="muted">Loading deliveries...</p>}
      {ace && cars.length > 0 && <Figures open={cars.filter((c) => c.step < steps.length - 1)} late={lateCount} />}

      {ready && cars.length === 0 && (
        <div className="card dk-del-empty">
          <Empty icon={Truck} title="No cars to deliver">
            Sold cars show here from deposit to handover, and for 30 days after handover.
          </Empty>
        </div>
      )}

      {ready && cars.length > 0 && ace && (
        <AceBoard steps={steps} cars={cars} onMove={moveTo} onDate={setHandover} />
      )}

      {ready && cars.length > 0 && !ace && (
        <div className="dk-del-scroll">
          <div className="dk-del-board">
            {steps.map((name, i) => {
              const list = cars.filter((c) => c.step === i).sort(byHandover);
              return (
                <section className="dk-del-col" key={name}>
                  <h3>
                    <span>{name}</span>
                    <span className="dk-del-count">{list.length}</span>
                  </h3>
                  {list.length === 0 && <div className="dk-del-none">Nothing here</div>}
                  {list.map((car) => (
                    <DeliveryCard
                      key={car.car_id}
                      car={car}
                      steps={steps}
                      onBack={() => moveTo(car, car.step - 1)}
                      onNext={() => moveTo(car, car.step + 1)}
                      onDate={(v) => setHandover(car, v)}
                    />
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      )}

      <Style />
    </>
  );
}

// How many are waiting, how many are on time and the next handover (ACE's look).
function Figures({ open, late }) {
  const next = open.filter((c) => c.handover_date && !isLate(c)).sort(byHandover)[0];
  return (
    <div className="grid-3 figs" style={{ marginBottom: 18 }}>
      <StatCard mood="count" label="To hand over" sub={open.length === 1 ? "car" : "cars"} value={open.length} />
      <StatCard mood={late ? "bad" : "good"} label="On time" sub={late ? `${late} past the date` : "None late"} value={`${open.length - late} of ${open.length}`} />
      <StatCard label="Next handover" sub={next ? `${next.buyer_name || "No buyer named"} · ${next.reg}` : "No date set"} value={next ? shortDate(next.handover_date.slice(0, 10)) : "None"} />
    </div>
  );
}

function Header({ lateCount, loaded = true }) {
  return (
    <div className="page-head dk-del-head">
      <div className="dk-del-title">
        <span className="dk-del-chip" aria-hidden="true"><Truck size={22} /></span>
        <div>
          <h1>Deliveries</h1>
          <p className="muted">Every sold car from deposit to handover. Use the button on a card to move it to the next step.</p>
        </div>
      </div>
      {loaded && (lateCount > 0
        ? <Badge tone="red">{lateCount} past handover date</Badge>
        : <Badge tone="green">All on time</Badge>)}
    </div>
  );
}

function DeliveryCard({ car, steps, onBack, onNext, onDate }) {
  const step = car.step;
  const late = isLate(car);
  const pct = ringPct(step);
  const owed = Number(car.owed || 0);
  const handover = (car.handover_date || "").slice(0, 10);

  return (
    <article className={`dk-del-card${late ? " is-late" : ""}`}>
      <div className="dk-del-top">
        <a className="dk-del-plate" href={`/admin/car/${car.car_id}`}>{car.reg}</a>
        <span
          className="dk-del-ring"
          style={{ "--p": pct, "--dk-ring": late ? "var(--red)" : GREEN }}
          role="img"
          aria-label={`${pct}% through the steps${late ? ', late' : ''}`}
        >
          <b>{pct}%</b>
        </span>
      </div>

      <div className="dk-del-car">{car.make_model}</div>
      <div className="dk-del-who">
        {car.buyer_name || "No buyer named"}
        {late && <span className="dk-del-late"> · Late</span>}
      </div>

      <label className="dk-del-date-row">
        <span>Handover</span>
        <input
          type="date"
          className="dk-del-date"
          value={handover}
          onChange={(e) => onDate(e.target.value)}
          aria-label={`Handover date for ${car.reg}`}
        />
      </label>

      <div className="dk-del-money">
        <span>Paid {money(car.paid || 0)}</span>
        <a href="/admin/invoices" className={`dk-del-owed${owed > 0 ? " is-owed" : ""}`}>
          Owed {money(car.owed || 0)}
        </a>
      </div>

      <div className="dk-del-actions">
        {step > 0 ? (
          <button
            type="button"
            className="dk-del-back"
            onClick={onBack}
            aria-label={`Move back to ${steps[step - 1]}`}
            title={`Move back to ${steps[step - 1]}`}
          >
            <ArrowLeft size={16} />
          </button>
        ) : <span />}
        {step < LAST_STEP ? (
          <button type="button" className="dk-del-next" onClick={onNext}>
            {steps[step + 1]} →
          </button>
        ) : (
          <span className="dk-del-done">Handed over</span>
        )}
      </div>
    </article>
  );
}

// ACE's board: six step columns, each car as a photo card with its actions.
function AceBoard({ steps, cars, onMove, onDate }) {
  return (
    <div className="ace-del-scroll">
      <div className="ace-del-board">
        {steps.map((name, i) => {
          const list = cars.filter((c) => c.step === i).sort(byHandover);
          return (
            <section className="ace-del-col" key={name}>
              <header className="ace-del-head">
                <h3>{name}</h3>
                <b className="ace-del-count">{list.length}</b>
              </header>
              {list.length === 0 && <p className="ace-del-none">Nothing here</p>}
              {list.map((car) => (
                <AceCar
                  key={car.car_id}
                  car={car}
                  steps={steps}
                  onBack={() => onMove(car, car.step - 1)}
                  onNext={() => onMove(car, car.step + 1)}
                  onDate={(v) => onDate(car, v)}
                />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

// The photo, or a quiet box with a car icon when the car has no photo (or it fails to load).
function CarPic({ car }) {
  const [failed, setFailed] = useState(false);
  if (!car.photo_id || failed) {
    return <div className="ace-del-pic is-empty" aria-hidden="true"><Car size={28} /></div>;
  }
  return <img className="ace-del-pic" src={photoUrl(car.photo_id)} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function AceCar({ car, steps, onBack, onNext, onDate }) {
  const step = car.step;
  const late = isLate(car);
  const pct = ringPct(step);
  const owed = Number(car.owed || 0);
  const handover = (car.handover_date || "").slice(0, 10);

  return (
    <article className={`ace-del-car${late ? " is-late" : ""}`}>
      <CarPic car={car} />

      <div className="ace-del-top">
        <a className="ace-del-plate" href={`/admin/car/${car.car_id}`}>{car.reg}</a>
        {step > 0 && (
          <button
            type="button"
            className="ace-del-back"
            onClick={onBack}
            aria-label={`Move back to ${steps[step - 1]}`}
            title={`Move back to ${steps[step - 1]}`}
          >
            <ArrowLeft size={16} />
          </button>
        )}
      </div>

      <h4 className="ace-del-name">{car.make_model}</h4>
      <p className="ace-del-who">
        {car.buyer_name || "No buyer named"}
        {late && <span className="ace-del-late"> · Late</span>}
      </p>

      <div
        className="ace-del-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`${pct}% through the steps${late ? ", late" : ""}`}
      >
        <i style={{ width: `${pct}%` }} />
      </div>

      <small className="ace-del-pct">{pct}%</small>

      <label className="ace-del-field">
        <span>Handover</span>
        <input
          type="date"
          className="ace-del-date"
          value={handover}
          onChange={(e) => onDate(e.target.value)}
          aria-label={`Handover date for ${car.reg}`}
        />
      </label>

      <div className="ace-del-money">
        <span>Paid {money(car.paid || 0)}</span>
        <a href="/admin/invoices" className={`ace-del-owed${owed > 0 ? " is-owed" : ""}`}>
          Owed {money(car.owed || 0)}
        </a>
      </div>

      {step < LAST_STEP ? (
        <button type="button" className="ace-del-next" onClick={onNext}>
          {steps[step + 1]} <ArrowRight size={16} />
        </button>
      ) : (
        <span className="ace-del-done">Handed over</span>
      )}
    </article>
  );
}

function Style() {
  return (
    <style>{`
      .dk-del-title { display: flex; gap: 14px; align-items: center; min-width: 0; }
      .dk-del-chip { width: 44px; height: 44px; border-radius: 12px; background: ${GREEN}; color: #fff;
        display: grid; place-items: center; flex: none; }
      .dk-del-empty { margin-top: 8px; }
      .dk-del-scroll { overflow-x: auto; padding-bottom: 8px; min-width: 0; }
      .dk-del-board { display: grid; grid-template-columns: repeat(6, minmax(230px, 1fr)); gap: 12px; align-items: start; }
      .dk-del-col { background: var(--panel-2); border-radius: var(--radius); padding: 12px; min-height: 260px; min-width: 0; }
      .dk-del-col h3 { font-size: 13px; font-weight: 500; color: var(--ink); display: flex; justify-content: space-between;
        align-items: center; gap: 8px; padding: 2px 4px 12px; }
      .dk-del-count { background: var(--w-card, #fff); border-radius: 999px; padding: 0 8px; font-size: 12px; color: var(--muted); }
      .dk-del-none { font-size: 13px; color: var(--muted); padding: 4px; }
      .dk-del-card { background: var(--surface); border-radius: 12px; padding: 12px; margin-bottom: 10px;
        box-shadow: var(--card-shadow); border: 1px solid var(--w-line, rgba(28, 45, 107, .06)); border-left: 4px solid transparent; }
      .dk-del-card.is-late { border-left-color: var(--red); }
      .dk-del-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .dk-del-plate { display: inline-block; background: #FACC15; color: #111; font-weight: 600; letter-spacing: .03em;
        border-radius: 6px; padding: 1px 8px; font-size: 12.5px; white-space: nowrap; text-decoration: none;
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .12); }
      .dk-del-plate:hover { text-decoration: underline; }
      .dk-del-ring { --p: 0; --dk-ring: ${GREEN}; width: 44px; height: 44px; border-radius: 50%; flex: none;
        background: conic-gradient(var(--dk-ring) calc(var(--p) * 1%), var(--w-line, rgba(17, 17, 17, .08)) 0);
        display: grid; place-items: center; }
      .dk-del-ring::before { content: ""; grid-area: 1 / 1; width: 34px; height: 34px; border-radius: 50%; background: var(--w-card, #fff); }
      .dk-del-ring b { grid-area: 1 / 1; font-size: 11px; font-weight: 600; z-index: 1; color: var(--ink); }
      .dk-del-car { font-size: 14px; font-weight: 500; color: var(--ink); margin-top: 10px; overflow-wrap: anywhere; }
      .dk-del-who { font-size: 12.5px; color: var(--muted); margin-top: 2px; overflow-wrap: anywhere; }
      .dk-del-late { color: var(--red); font-weight: 600; }
      .dk-del-date-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 10px;
        font-size: 12.5px; color: var(--muted); }
      .dk-del-date { height: 30px; border: 1px solid var(--border-strong); border-radius: var(--radius-xs); padding: 0 6px;
        font: inherit; font-size: 12.5px; color: var(--ink); background: var(--w-card, #fff); min-width: 0; }
      .dk-del-date:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      .dk-del-money { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; font-size: 12.5px; color: var(--muted); }
      .dk-del-owed { color: var(--muted); text-decoration: none; font-weight: 500; }
      .dk-del-owed.is-owed { color: var(--red); font-weight: 600; }
      .dk-del-owed:hover { text-decoration: underline; }
      .dk-del-actions { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 12px; }
      .dk-del-back { width: 32px; height: 32px; border: 0; border-radius: var(--radius-xs); background: var(--panel-2);
        color: var(--ink); display: grid; place-items: center; cursor: pointer; flex: none; }
      .dk-del-back:hover { background: var(--w-soft, #EBEBEB); }
      .dk-del-next { height: 32px; border: 0; border-radius: var(--radius-xs); background: var(--ink); color: var(--on-ink, #fff);
        padding: 0 12px; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; text-align: center;
        min-width: 0; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dk-del-next:hover { background: var(--primary-hover); }
      .dk-del-back:focus-visible, .dk-del-next:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      .dk-del-done { font-size: 12.5px; font-weight: 500; color: ${GREEN}; background: var(--green-bg);
        border-radius: 999px; padding: 4px 12px; }
      @media (max-width: 899px) {
        .dk-del-head { flex-wrap: wrap; gap: 12px; min-width: 0; }
        .dk-del-scroll { scroll-snap-type: x mandatory; overscroll-behavior-x: contain; }
        .dk-del-board { grid-template-columns: repeat(6, 85vw); }
        .dk-del-col { scroll-snap-align: start; }
        .dk-del-plate { white-space: normal; overflow-wrap: anywhere; }
        .dk-del-money { flex-wrap: wrap; }
        .dk-del-date { height: 40px; }
        .dk-del-back { width: 40px; height: 40px; }
        .dk-del-next { height: 40px; min-height: 40px; padding: 8px 12px; line-height: 1.25; white-space: normal;
          overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
      }
      @media (max-width: 640px) {
        .dk-del-title h1 { font-size: 22px; }
      }
    `}</style>
  );
}
