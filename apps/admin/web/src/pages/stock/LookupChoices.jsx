import { Car, Check, ListChecks, PoundSterling } from "lucide-react";
import { pence } from "../../components/VehicleData.jsx";
import "./add-car.css";

// What can be looked up from the reg, each paid for on its own. The last choice is remembered.
export const LOOKUPS = [
  { key: "details", cost: "check", name: "Details", hint: "Make, colour, MOT and mileage history", icon: Car },
  { key: "valuation", cost: "valuation", name: "Value", hint: "Trade, part exchange and forecourt", icon: PoundSterling },
  { key: "spec", cost: "spec", name: "Features", hint: "Suggested for the website", icon: ListChecks },
];
export const ALL = LOOKUPS.map((x) => x.key);
export const savedChoice = () => {
  try {
    const v = JSON.parse(localStorage.getItem("ac-lookups"));
    return Array.isArray(v) && v.some((k) => ALL.includes(k)) ? ALL.filter((k) => v.includes(k)) : ALL;
  } catch {
    return ALL;
  }
};
export function LookupChoices({ keys = ALL, want, have, price, checking, onToggle }) {
  return (
    <div className={`ac-looks${keys.length === 2 ? " is-two" : ""}`} role="group" aria-label="What to look up">
      {LOOKUPS.filter((x) => keys.includes(x.key)).map(({ key, name, hint, icon: Icon }) => {
        const got = have.includes(key);
        const on = got || want.includes(key);
        return (
          <button key={key} type="button" aria-pressed={on} disabled={got} className={got ? "is-got" : ""} onClick={() => onToggle(key)}>
            <span className="ac-look-tick" aria-hidden="true">{on && <Check size={14} />}</span>
            <span className="ac-look-name"><Icon size={16} aria-hidden="true" />{name}</span>
            <small>{hint}</small>
            <b>{got ? "Found" : checking ? "Checking…" : price(key) ? pence(price(key)) : "Saved, free"}</b>
          </button>
        );
      })}
    </div>
  );
}
