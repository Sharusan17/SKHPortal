"use client";

import { useEffect, useRef, useState } from "react";
import { createEnquiry, getInstantValuation, lookupVehicle, type InstantValuation, type VehicleData } from "@/shared/lib/api";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { otherWays, waLink } from "@/shared/lib/settings";
import SentPanel from "@/shared/components/SentPanel";

type CarOption = { id: string; slug: string; label: string };

const MAX_PHOTOS = 6;

// "£13,250 to £13,600", or one price if that's all we got.
const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;
const priceText = ({ low, offer }: InstantValuation) => (offer ? (low ? `${pounds(low)} to ${pounds(offer)}` : pounds(offer)) : null);

const LOOKUP_ERRORS: Record<string, string> = {
  not_found: "We couldn't find that registration. Check it, or carry on and tell us about the car yourself.",
  invalid: "That doesn't look like a UK registration. Check it and try again.",
  busy: "Too many lookups just now. Carry on and tell us about the car yourself.",
  unavailable: "We couldn't look the car up just now. Carry on and tell us about the car yourself.",
  off: "Carry on and tell us about the car yourself.",
};

type Step = 1 | 2 | 3 | 4;
const STEPS = ["Your car", "Check it", "About it", "Your details"];

const ukDate = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(+d) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

/** The lines a DVLA result adds to the request and shows in the card. */
function dvlaRows(v: VehicleData): [string, string][] {
  const rows: [string, string | null][] = [
    ["Make", v.make],
    ["Colour", v.colour],
    ["Year", v.year ? String(v.year) : null],
    ["Fuel", v.fuel],
    ["Engine", v.engineCc ? `${v.engineCc.toLocaleString("en-GB")} cc` : null],
    ["MOT", v.motStatus ? v.motStatus + (v.motExpiry ? `, until ${ukDate(v.motExpiry)}` : "") : null],
    ["Tax", v.taxStatus ? v.taxStatus + (v.taxDue ? `, due ${ukDate(v.taxDue)}` : "") : null],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}

// Shrink a photo on the device (longest side 1600px, JPEG) so uploads stay quick on mobile data.
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unreadable")); };
    img.src = url;
  });
}

export default function SellCarForm({ cars, preselect, lookup = false, instant = false }: {
  cars: CarOption[]; preselect: string; lookup?: boolean; instant?: boolean;
}) {
  const site = useSite();
  const info = useSettings();
  const waWithText = (t: string) => waLink(info, t);
  const initialCar = cars.find((c) => c.slug === preselect);
  const [step, setStep] = useState<Step>(1);
  const [f, setF] = useState({
    reg: "", mileage: "", makeModel: "", notes: "", finance: "No", service: "", keys: "",
    partex: initialCar ? "Yes" : "No",
    target: initialCar?.id ?? "", targetText: "",
    first: "", last: "", phone: "", email: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  // the instant price or range as shown, if we could get one; then whether they asked for the appraisal
  const [offer, setOffer] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoNote, setPhotoNote] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const [dvla, setDvla] = useState<VehicleData | null>(null);
  const [looking, setLooking] = useState(false);
  const [lookNote, setLookNote] = useState("");
  // the make and model we filled in from the reg (the customer can still change it)
  const [found, setFound] = useState("");

  // Bring the top of the card into view on each new step (phones especially).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = top.current;
    // keep clear of the sticky header (about 90px tall)
    if (el && el.getBoundingClientRect().top < 90) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 100, behavior: "smooth" });
    el?.querySelector<HTMLElement>("input, select, button.ap-btn")?.focus({ preventScroll: true });
  }, [step, sent, accepted]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const partex = f.partex === "Yes";
  const name = [f.first.trim(), f.last.trim()].filter(Boolean).join(" ");
  const targetLabel = cars.find((c) => c.id === f.target)?.label ?? f.targetText;
  const miles = Number(f.mileage.replace(/\D/g, ""));
  const plate = f.reg.toUpperCase().replace(/\s+/g, " ").trim();

  // The price and the car's name come from one paid lookup, which the backend remembers for the day.
  const canPrice = instant && /\d/.test(f.mileage);

  // Step 1: reg and mileage. Fill in the make and model if we can, then show the DVLA's details if that
  // lookup is on, or go straight to the questions.
  async function findCar(e: React.FormEvent) {
    e.preventDefault();
    setLookNote("");
    setLooking(true);
    const [value, r] = await Promise.all([
      canPrice ? getInstantValuation(site, plate, miles) : null,
      lookup ? lookupVehicle(site, f.reg) : null,
    ]);
    setLooking(false);
    const car = value?.car ?? "";
    // keep what the customer typed themselves
    setF((s) => (!s.makeModel.trim() || s.makeModel === found ? { ...s, makeModel: car } : s));
    setFound(car);
    if (!r) { setStep(3); return; }
    if ("error" in r) { setDvla(null); setLookNote(LOOKUP_ERRORS[r.error] ?? LOOKUP_ERRORS.unavailable); return; }
    setDvla(r);
    setStep(2);
  }

  function confirmCar() {
    // start the make and model box with the make, so the customer only adds the model
    if (dvla?.make) setF((s) => (s.makeModel.trim() ? s : { ...s, makeModel: dvla.make + " " }));
    setStep(3);
  }

  async function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((x) => x.type.startsWith("image/"));
    e.target.value = "";
    const room = MAX_PHOTOS - photos.length;
    setPhotoNote(files.length > room ? `Up to ${MAX_PHOTOS} photos, so we added the first ${Math.max(room, 0)}.` : "");
    const shrunk: string[] = [];
    for (const file of files.slice(0, Math.max(room, 0))) {
      try { shrunk.push(await shrink(file)); } catch { setPhotoNote("One photo couldn't be read, so we left it out."); }
    }
    setPhotos((p) => [...p, ...shrunk].slice(0, MAX_PHOTOS));
  }

  // forWhatsApp: the chat can't carry the photos, so ask the customer to send them there instead.
  function summary(forWhatsApp = false) {
    const lines = [
      partex ? "Sell your car: part exchange" : "Sell your car",
      `Reg: ${plate}`,
      `Mileage: ${miles ? miles.toLocaleString("en-GB") : f.mileage}`,
      f.makeModel.trim() && `Car: ${f.makeModel.trim()}`,
      ...(dvla ? ["DVLA check:", ...dvlaRows(dvla).map(([k, v]) => `  ${k}: ${v}`)] : []),
      f.service && `Service history: ${f.service}`,
      f.keys && `Keys: ${f.keys}`,
      `Outstanding finance: ${f.finance}`,
      `Part exchange: ${f.partex}`,
      partex && `Against: ${targetLabel || "not chosen yet"}`,
      f.notes && `Notes: ${f.notes}`,
      name && `Name: ${name}`,
      f.phone && `Phone: ${f.phone}`,
      photos.length > 0 && (forWhatsApp ? "Photos: I'll send them in this chat" : `Photos: ${photos.length} attached`),
    ];
    return lines.filter(Boolean).join("\n");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    // Get the instant price first so the team sees the figure the customer was shown.
    const price = canPrice ? priceText(await getInstantValuation(site, plate, miles)) : null;
    const message = summary() + (price ? `\nInstant valuation shown: ${price} (valid 7 days, subject to a full appraisal)` : "");
    try {
      await createEnquiry(site, {
        name,
        email: f.email,
        phone: f.phone,
        division: "valuation",
        message,
        vehicleId: partex && f.target ? f.target : undefined,
        photos: photos.length ? photos : undefined,
      });
      setOffer(price);
      setSent(message);
    } catch {
      setError(`Something went wrong. Please try again, ${otherWays(info)}.`);
    } finally {
      setBusy(false);
    }
  }

  async function acceptOffer() {
    if (!offer) return;
    setAccepting(true);
    setError("");
    try {
      await createEnquiry(site, {
        name, email: f.email, phone: f.phone, division: "valuation",
        message: `APPRAISAL REQUESTED. Instant valuation: ${offer} for ${plate}${miles ? ` at ${miles.toLocaleString("en-GB")} miles` : ""}.\nThe customer wants to go ahead. Call them to book the full appraisal.\n\n` + sent,
        vehicleId: partex && f.target ? f.target : undefined,
      });
      setAccepted(true);
    } catch {
      setError(`Something went wrong. Please try again, or call us on ${info.phone} to book.`);
    } finally {
      setAccepting(false);
    }
  }

  // The instant price: shown once their details are in, with Book my appraisal.
  if (sent && offer && !accepted) {
    const until = new Date(Date.now() + 7 * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    return (
      <div className="ap-card sc-card" ref={top}>
        <div className="sc-offer" role="status" aria-live="polite">
          <p className="sc-offer-car">{[dvla?.year, f.makeModel.trim() || dvla?.make].filter(Boolean).join(" ")}</p>
          <div className="sc-tags"><span className="sc-plate">{plate}</span><span>{miles.toLocaleString("en-GB")} miles</span></div>
          <h2>Great news, {f.first.trim() || "here's your valuation"}</h2>
          <p>Here’s your free valuation</p>
          <strong className={`sc-price${offer.includes(" to ") ? " is-range" : ""}`}>{offer}</strong>
          <span className="sc-expiry">Valid until {until}</span>
          <p className="sc-small">
            Based on the details you gave us and subject to a full appraisal. Book it and we’ll contact you within 24 hours to arrange
            {partex ? " your appraisal and part exchange." : " your appraisal, then collection and payment."}
          </p>
          {error && <p className="ap-error">{error}</p>}
          <div className="ap-actions sc-offer-actions">
            <button type="button" className="ap-btn solid" onClick={acceptOffer} disabled={accepting}>{accepting ? "Sending…" : "Book my appraisal"}</button>
            {info.whatsapp
              ? <a className="ap-btn outline" href={waWithText(`Hi, I've just valued my ${plate} on your website at ${offer}. Can we talk about it?`)} target="_blank" rel="noopener noreferrer">Talk to us first</a>
              : <a className="ap-btn outline" href={info.tel}>Talk to us first</a>}
          </div>
        </div>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="ap-card" ref={top}>
        <SentPanel
          title={accepted ? "Appraisal requested" : `Thanks, ${f.first.trim() || "we've got it"}`}
          steps={accepted ? [
            `We call you on ${f.phone} within 24 hours to book a full appraisal.`,
            "We appraise the car and confirm your final price.",
            partex ? "We take it off the price of your next car." : "We collect the car and pay you.",
          ] : [
            "We look over your car's details" + (photos.length ? " and photos." : "."),
            `We call you on ${f.phone} with ${offer ? "a firm price" : "a valuation"}, usually the same day.`,
            partex ? "Agree a price and put it towards your next car." : "Agree a price and we collect the car and pay you.",
          ]}
          actions={<>
            {info.whatsapp && <a className="ap-btn wa" href={waWithText(summary(true))} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>}
            <a className="ap-btn outline" href={site.href("/stock")}>Browse stock</a>
          </>}
        >
          {accepted && offer
            ? `Your valuation for ${plate} is ${offer}, subject to a full appraisal. We'll be in touch within 24 hours, or message us on WhatsApp to speed things up.`
            : `Your valuation request is in${photos.length > 0 ? `, with ${photos.length} ${photos.length === 1 ? "photo" : "photos"}` : ""}. Want an answer faster? Send it to us on WhatsApp too.`}
        </SentPanel>
      </div>
    );
  }

  // Which steps the customer actually sees: without the lookup, "Check it" is skipped.
  const shown = (lookup ? [1, 2, 3, 4] : [1, 3, 4]) as Step[];
  const bar = (
    <ol className="sc-steps" aria-label="Progress">
      {shown.map((s, i) => (
        <li key={s} className={s === step ? "on" : s < step ? "done" : ""} aria-current={s === step ? "step" : undefined}>
          <b>{i + 1}</b><span>{STEPS[s - 1]}</span>
        </li>
      ))}
    </ol>
  );
  const back = (to: Step) => (
    <button type="button" className="ap-btn outline" onClick={() => setStep(to)}>Back</button>
  );

  return (
    <div className="ap-card sc-card" ref={top}>
      {bar}

      {step === 1 && (
        <form onSubmit={findCar}>
          <h2>Sell your car</h2>
          <p>Enter your reg and mileage to get started. It’s free and there’s no obligation.</p>
          <div className="sc-start">
            <label className="sc-plate-in">
              <span className="sr-only">Registration</span>
              <input className="upper" required placeholder="ENTER REG" value={f.reg} autoComplete="off" maxLength={10} readOnly={looking}
                onChange={(e) => {
                  const reg = e.target.value;
                  setF((s) => ({ ...s, reg, makeModel: "" })); // a new reg is another car
                  setFound(""); setDvla(null); setLookNote("");
                }} />
            </label>
            <label className="ap-field sc-miles">
              <span className="sr-only">Mileage</span>
              <input required inputMode="numeric" placeholder="Mileage" readOnly={looking} value={f.mileage} onChange={set("mileage")} />
            </label>
            <button className="ap-btn solid" type="submit" disabled={looking}>{looking ? "Finding your car…" : "Value my car"}</button>
          </div>
          {lookNote && (
            <div className="sc-note" role="status">
              <p>{lookNote}</p>
              {!lookNote.startsWith("That doesn't") && (
                <button type="button" className="ap-btn outline" onClick={() => { setLookNote(""); setStep(3); }}>Carry on</button>
              )}
            </div>
          )}
        </form>
      )}

      {step === 2 && dvla && (
        <div className="sc-found">
          <h2>We found your car</h2>
          <div className="sc-car">
            <strong>{[dvla.year, found || dvla.make].filter(Boolean).join(" ") || "Your car"}</strong>
            {dvla.colour && <span className="sc-sub">{dvla.colour}{dvla.fuel ? ` · ${dvla.fuel}` : ""}</span>}
            <div className="sc-tags">
              <span className="sc-plate">{plate}</span>
              <span>{miles ? `${miles.toLocaleString("en-GB")} miles` : f.mileage}</span>
            </div>
            <dl>{dvlaRows(dvla).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
          <div className="ap-actions sc-two">
            {back(1)}
            <button type="button" className="ap-btn solid" onClick={confirmCar}>That’s my car</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <form onSubmit={(e) => { e.preventDefault(); setStep(4); }}>
          <h2>Tell us about it</h2>
          <p>{dvla || found ? `Your ${[dvla?.year, found || dvla?.make].filter(Boolean).join(" ")}, ${plate}.` : `${plate}${miles ? `, ${miles.toLocaleString("en-GB")} miles` : ""}.`} A few details help us give you the best price.</p>
          <div className="ap-grid">
            <label className="ap-field"><span>Make and model{found ? " (change it if it's not right)" : dvla ? " (add the model)" : ""}</span><input required={!dvla} placeholder="e.g. BMW 320d M Sport" value={f.makeModel} onChange={set("makeModel")} /></label>
            <label className="ap-field"><span>Any finance left on it?</span>
              <select value={f.finance} onChange={set("finance")}><option>No</option><option>Yes</option><option>Not sure</option></select>
            </label>
            <label className="ap-field"><span>Service history</span>
              <select required value={f.service} onChange={set("service")}>
                <option value="" disabled>Choose…</option>
                <option>Full service history</option><option>Part service history</option><option>No service history</option>
              </select>
            </label>
            <label className="ap-field"><span>How many keys?</span>
              <select required value={f.keys} onChange={set("keys")}>
                <option value="" disabled>Choose…</option>
                <option>1</option><option>2</option><option>3 or more</option>
              </select>
            </label>
          </div>
          <label className="ap-field"><span>Condition and extras (optional)</span><textarea value={f.notes} onChange={set("notes")} placeholder="Small scuff on the rear bumper, panoramic roof, new tyres…" /></label>

          <div className="ap-field">
            <span>Photos of your car (optional, up to {MAX_PHOTOS})</span>
            <p className="ap-hint">Front, back, both sides, the interior and any damage help us give you a better price.</p>
            <div className="ap-photos">
              {photos.map((src, i) => (
                <div className="ap-photo" key={i}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Photo ${i + 1} of your car`} />
                  <button type="button" onClick={() => { setPhotos((p) => p.filter((_, j) => j !== i)); setPhotoNote(""); }} aria-label={`Remove photo ${i + 1}`}>×</button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button type="button" className="ap-photo-add" onClick={() => fileInput.current?.click()}>
                  <span aria-hidden="true">+</span>{photos.length ? "Add more" : "Add photos"}
                </button>
              )}
            </div>
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
            {photoNote && <p className="ap-hint">{photoNote}</p>}
          </div>
          <div className="ap-actions sc-two">
            {back(dvla ? 2 : 1)}
            <button type="submit" className="ap-btn solid">Continue</button>
          </div>
        </form>
      )}

      {step === 4 && (
        <form onSubmit={submit}>
          <h2>Your details</h2>
          <p>Fill in your details below to receive your valuation.</p>
          <div className="ap-grid">
            <label className="ap-field"><span>First name</span><input required autoComplete="given-name" value={f.first} onChange={set("first")} /></label>
            <label className="ap-field"><span>Last name</span><input required autoComplete="family-name" value={f.last} onChange={set("last")} /></label>
            <label className="ap-field"><span>Email address</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
            <label className="ap-field"><span>Phone number</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
            <label className="ap-field"><span>Is this a part-exchange?</span>
              <select value={f.partex} onChange={set("partex")}><option>No</option><option>Yes</option></select>
            </label>
            {partex && (cars.length > 0 ? (
              <label className="ap-field"><span>Against which car?</span>
                <select value={f.target} onChange={set("target")}>
                  <option value="">Not sure yet</option>
                  {cars.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
            ) : (
              <label className="ap-field"><span>Which car are you interested in?</span><input value={f.targetText} onChange={set("targetText")} placeholder="Optional" /></label>
            ))}
          </div>

          {error && <p className="ap-error">{error}</p>}
          <div className="ap-actions sc-two">
            {back(3)}
            <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Get my valuation"}</button>
          </div>
          {info.whatsapp && <p className="ap-hint sc-wa">Prefer WhatsApp? <a href={waWithText(summary(true))} target="_blank" rel="noopener noreferrer">Send your details there instead</a>{photos.length > 0 ? " and attach your photos in the chat." : "."}</p>}
        </form>
      )}
    </div>
  );
}
