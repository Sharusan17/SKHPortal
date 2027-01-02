"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { autocareCarEnabled, findAutocareCar, type AutocareCar } from "@/shared/lib/api";
import { useSite } from "@/shared/components/SiteProvider";
import { bookPath } from "./data";
import { serviceName } from "./services";

// "Find my car": the car behind a reg, and what may be worth booking for it. Each new car costs the business a
// few pence, so nothing is looked up until the button is pressed. Booking without it always works.

const HANDOVER = "autocare-reg"; // the reg from the main page's box. Kept out of the address.
const date = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const mot = (c: AutocareCar) => c.lastMot && `${c.lastMot.miles !== null ? `${c.lastMot.miles.toLocaleString("en-GB")} miles, ` : ""}${date(c.lastMot.date)}${c.lastMot.passed ? "" : " (failed)"}`;

const SORRY = {
  not_found: "We couldn’t find that reg. Check it, or just carry on: we’ll ask about the car when we ring.",
  invalid: "That doesn’t look like a UK reg. Check it, or just carry on.",
  other: "We can’t look cars up right now. Carry on and we’ll ask about the car when we ring.",
};

/** Whether the lookup is switched on; false until we know. */
export function useLookup() {
  const site = useSite();
  const [on, setOn] = useState(false);
  useEffect(() => {
    let here = true;
    void autocareCarEnabled(site).then((v) => here && setOn(v));
    return () => { here = false; };
  }, [site]);
  return on;
}

/** The booking form's car: found, then confirmed by the customer. Typing another reg forgets it. */
export function useCar(reg: string, setReg: (reg: string) => void) {
  const site = useSite();
  const on = useLookup();
  const [car, setCar] = useState<AutocareCar | null>(null);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sorry, setSorry] = useState("");
  const [waiting, setWaiting] = useState(""); // a reg brought over from the main page
  const turn = useRef(0);

  const forget = () => { turn.current++; setCar(null); setMine(false); setBusy(false); setSorry(""); };
  async function find(raw = reg) {
    forget();
    const mineNow = turn.current;
    setBusy(true);
    const r = await findAutocareCar(site, raw.trim());
    if (mineNow !== turn.current) return; // they've typed another since
    setBusy(false);
    if ("car" in r) setCar(r.car);
    else setSorry(r.error === "not_found" || r.error === "invalid" ? SORRY[r.error] : SORRY.other);
  }

  useEffect(() => {
    try {
      const r = sessionStorage.getItem(HANDOVER);
      sessionStorage.removeItem(HANDOVER);
      if (r) { setReg(r); setWaiting(r); }
    } catch { /* storage is off: they type it here */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!on || !waiting) return;
    setWaiting("");
    if (waiting === reg) void find(waiting); // they pressed "Find my car" on the main page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, waiting]);

  return { on, car, mine, busy, sorry, find, forget, confirm: () => setMine(true) };
}
export type CarState = ReturnType<typeof useCar>;

/** The found car, and "Is this your car?". */
export function FoundCar({ at, onNo }: { at: CarState; onNo: () => void }) {
  const { car, mine, sorry, busy, confirm } = at;
  return (
    <div aria-live="polite">
      {busy && <p className="ac-hint">Looking up your car…</p>}
      {sorry && <p className="ac-hint">{sorry}</p>}
      {car && (
        <div className="ac-found">
          <h3>{car.name}</h3>
          <dl>
            {car.year && <div><dt>Year</dt><dd>{car.year}</dd></div>}
            {car.colour && <div><dt>Colour</dt><dd>{car.colour}</dd></div>}
            {car.fuel && <div><dt>Fuel</dt><dd>{car.fuel}</dd></div>}
            {car.lastMot && <div><dt>Last MOT</dt><dd>{mot(car)}</dd></div>}
            {car.motDue && <div><dt>MOT due</dt><dd>{date(car.motDue)}</dd></div>}
          </dl>
          {mine ? <p className="ac-yes">That’s your car. <button type="button" className="ac-link" onClick={onNo}>Change it</button></p> : (
            <div className="ac-ask">
              <p>Is this your car?</p>
              <button type="button" className="ph-solid" onClick={confirm}>Yes, it’s mine</button>
              <button type="button" className="ph-outline" onClick={onNo}>No</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** What's worth checking, each with its reason. Nothing is ticked for them. */
export function Suggestions({ car, chosen, onPick }: { car: AutocareCar; chosen: string[]; onPick: (id: string, on: boolean) => void }) {
  if (!car.suggestions.length) return null;
  return (
    <div className="ac-sugg" role="group" aria-labelledby="ac-sugg-h">
      <h3 id="ac-sugg-h">Worth checking on your car</h3>
      <p>From its MOT record and age. Tick any you’d like us to look at.</p>
      {car.suggestions.map((s) => (
        <label key={s.id}>
          <input type="checkbox" checked={chosen.includes(s.id)} onChange={(e) => onPick(s.id, e.target.checked)} />
          <span><b>{serviceName(s.id)}</b>{s.why}</span>
        </label>
      ))}
    </div>
  );
}

/** The car's lines in the booking message (the admin's AutocarePage.jsx reads them back). */
export const carLines = (car: AutocareCar) => [
  `Car: ${[car.name, car.year, car.colour, car.fuel].filter(Boolean).join(", ")}`,
  car.lastMot && `Last MOT: ${mot(car)}`,
  car.motDue && `MOT due: ${date(car.motDue)}`,
];
export const suggestionLines = (car: AutocareCar) => car.suggestions.map((s) => `Suggested: ${serviceName(s.id)}: ${s.why}`);

/** The main page's reg box: takes the reg to the booking form. */
export function RegBox() {
  const site = useSite();
  const router = useRouter();
  const on = useLookup();
  const [reg, setReg] = useState("");
  return (
    <form className="ac-regbox" onSubmit={(e) => {
      e.preventDefault();
      try { sessionStorage.setItem(HANDOVER, reg.trim().toUpperCase()); } catch { /* they type it again there */ }
      router.push(site.href(bookPath()));
    }}>
      <div className="ac-plate"><span aria-hidden="true">UK</span>
        <input required maxLength={9} value={reg} onChange={(e) => setReg(e.target.value)} placeholder="YOUR REG" aria-label="Your registration" autoComplete="off" />
      </div>
      <button type="submit" className="ph-solid">{on ? "Find my car" : "Book it in"}</button>
    </form>
  );
}
