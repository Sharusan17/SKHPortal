"use client";

import { useId, useState } from "react";
import "./finance-calc.css";

// A plain budgeting tool: the customer types in their own interest rate.
// We never fill in a rate or link to an application, so it is not an offer of finance.

const TERMS = [12, 24, 36, 48, 60];
const gbp = (n: number, dp = 0) =>
  "£" + n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** Monthly payment for a loan, from the yearly APR (converted to a monthly rate). */
export function monthlyPayment(amount: number, apr: number, months: number) {
  if (amount <= 0 || months <= 0) return 0;
  const r = Math.pow(1 + apr / 100, 1 / 12) - 1;
  if (r === 0) return amount / months;
  return (amount * r) / (1 - Math.pow(1 + r, -months));
}

const num = (s: string) => {
  const n = Number(s.replace(/[£,\s%]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};

export default function FinanceCalc({ price = 0, theme = "light" }: { price?: number; theme?: "light" | "dark" }) {
  const id = useId();
  const [p, setP] = useState(price ? String(price) : "");
  const [d, setD] = useState("");
  const [t, setT] = useState(48);
  const [a, setA] = useState("");

  const priceN = num(p), depN = d === "" ? 0 : num(d), aprN = num(a);
  let err = "";
  if (p !== "" && !(priceN > 0)) err = "Enter the car price.";
  else if (Number.isNaN(depN) || depN < 0) err = "Enter a deposit of £0 or more.";
  else if (priceN > 0 && depN >= priceN) err = "The deposit needs to be less than the price.";
  else if (a !== "" && (Number.isNaN(aprN) || aprN < 0 || aprN > 50)) err = "Enter an interest rate between 0% and 50%.";

  const ready = !err && priceN > 0 && a !== "";
  const borrow = ready ? priceN - depN : 0;
  const mo = ready ? monthlyPayment(borrow, aprN, t) : 0;
  const interest = ready ? mo * t - borrow : 0;

  return (
    <div className={"fc fc-" + theme}>
      <div className="fc-grid">
        <label className="fc-field" htmlFor={id + "p"}>
          <span>Car price</span>
          <div className="fc-in"><i>£</i><input id={id + "p"} inputMode="decimal" placeholder="25,000" value={p} onChange={(e) => setP(e.target.value)} /></div>
        </label>
        <label className="fc-field" htmlFor={id + "d"}>
          <span>Deposit</span>
          <div className="fc-in"><i>£</i><input id={id + "d"} inputMode="decimal" placeholder="0" value={d} onChange={(e) => setD(e.target.value)} /></div>
        </label>
        <label className="fc-field" htmlFor={id + "a"}>
          <span>Your interest rate (APR)</span>
          <div className="fc-in"><input id={id + "a"} inputMode="decimal" placeholder="Enter your rate" value={a} onChange={(e) => setA(e.target.value)} /><i>%</i></div>
        </label>
        <div className="fc-field">
          <span id={id + "t"}>Term (months)</span>
          <div className="fc-terms" role="radiogroup" aria-labelledby={id + "t"}>
            {TERMS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={t === m} aria-label={`${m} months`} className={t === m ? "on" : ""} onClick={() => setT(m)}>
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {err && <p className="fc-err" role="alert">{err}</p>}

      <div className="fc-out" aria-live="polite">
        <div className="fc-mo">
          <span>Monthly payment</span>
          <strong>{ready ? gbp(mo, 2) : "–"}</strong>
          {!ready && !err && <em>Enter a price and your interest rate</em>}
          {ready && <em>over {t} months</em>}
        </div>
        <div className="fc-rows">
          <div><span>Amount borrowed</span><b>{ready ? gbp(borrow) : "–"}</b></div>
          <div><span>Total interest</span><b>{ready ? gbp(interest, 2) : "–"}</b></div>
          <div><span>Total payable</span><b>{ready ? gbp(mo * t + depN, 2) : "–"}</b></div>
        </div>
      </div>

      <p className="fc-note">
        For budgeting only. This is not a quote or an offer of finance, and we don&rsquo;t arrange finance.
        Real payments depend on the lender, your rate and any fees.
      </p>
    </div>
  );
}
