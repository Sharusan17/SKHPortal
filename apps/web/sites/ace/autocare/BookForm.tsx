"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createEnquiry } from "@/shared/lib/api";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import SentPanel from "@/shared/components/SentPanel";
import { otherWays, ukNow, waLink, type SiteSettings } from "@/shared/lib/settings";
import { MAX_PHOTOS, shrink } from "@/shared/lib/shrink";
import { WhatsAppIcon } from "@/shared/components/SocialIcons";
import { pagePath } from "./data";
import { carLines, FoundCar, Suggestions, suggestionLines, useCar } from "./FindCar";
import { Crumb, useOffered } from "./parts";
import { serviceName } from "./services";

const COMMON = ["valet", "ceramic", "ppf-front", "servicing", "brakes", "diagnostics", "scratch", "alloys", "wrap", "tint", "remap"];

/** The next ten days ACE is open, from tomorrow (UK dates, holiday closures left out). */
function openDays(s: SiteSettings): string[] {
  const out: string[] = [];
  const noon = Date.parse(`${ukNow().date}T12:00:00Z`);
  for (let n = 1; n <= 40 && out.length < 10; n++) {
    const { date, day } = ukNow(new Date(noon + n * 86400000));
    if (s.week[day] && !s.closedDates.some((c) => c.date === date)) out.push(date);
  }
  return out;
}
const say = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

export default function BookForm({ start }: { start?: string }) {
  const site = useSite();
  const info = useSettings();
  const { has, groups } = useOffered();
  const [picked, setPicked] = useState<string[]>(start ? [start] : []);
  const [all, setAll] = useState(false);
  const days = useMemo(() => openDays(info), [info]);
  const [choice, setChoice] = useState("");
  const day = choice === "any" || days.includes(choice) ? choice : "any";
  const [time, setTime] = useState("morning");
  const [f, setF] = useState({ reg: "", name: "", phone: "", email: "", notes: "" });
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoNote, setPhotoNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const work = useRef<HTMLFieldSetElement>(null);
  const plate = useRef<HTMLInputElement>(null);
  const look = useCar(f.reg, (reg) => setF((s) => ({ ...s, reg })));

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const every = groups.flatMap((g) => g.items.map((i) => i.id));
  const chosen = picked.filter(has);
  // the car they've said is theirs, with only the services ACE offers
  const car = look.mine && look.car ? { ...look.car, suggestions: look.car.suggestions.filter((s) => has(s.id)) } : null;
  const listed = (id: string) => !car?.suggestions.some((s) => s.id === id); // suggested ones have their own list
  const pills = (all ? every : [...new Set([...chosen, ...COMMON.filter(has)])]).filter(listed);
  const pick = (id: string, on: boolean) => { setError(""); setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id))); };
  const jobs = chosen.map(serviceName).join(", ");
  const when = day === "any" ? "Any day" : `${say(day, { weekday: "long", day: "numeric", month: "long" })}, ${time}`;

  const summary = (chat = false) => [
    "Autocare booking request",
    f.reg.trim() && `Reg: ${f.reg.trim().toUpperCase()}`,
    ...(car ? carLines(car) : []),
    jobs && `Work: ${jobs}`,
    `Preferred day: ${when}`,
    ...(car && !chat ? suggestionLines(car) : []),
    f.notes.trim() && `Notes: ${f.notes.trim()}`,
    f.name.trim() && `Name: ${f.name.trim()}`,
    f.phone.trim() && `Phone: ${f.phone.trim()}`,
    photos.length > 0 && (chat ? "Photos: I'll send them in this chat" : `Photos: ${photos.length} attached`),
  ].filter(Boolean).join("\n");

  async function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((x) => x.type.startsWith("image/"));
    e.target.value = "";
    const room = MAX_PHOTOS - photos.length;
    setPhotoNote(files.length > room ? `Up to ${MAX_PHOTOS} photos, so we added the first ${Math.max(room, 0)}.` : "");
    const shrunk: string[] = [];
    for (const x of files.slice(0, Math.max(room, 0))) {
      try { shrunk.push(await shrink(x)); } catch { setPhotoNote("One photo couldn’t be read, so we left it out."); }
    }
    setPhotos((p) => [...p, ...shrunk].slice(0, MAX_PHOTOS));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen.length) {
      setError("Pick at least one thing you’d like done.");
      work.current?.querySelector("input")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createEnquiry(site, {
        name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), division: "autocare", message: summary(), photos: photos.length ? photos : undefined,
      });
      setSent(summary(true));
      window.scrollTo(0, 0);
    } catch {
      setError(`That didn’t send. Please try again, ${otherWays(info)}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="wrap ac-sent">
        <SentPanel title="Thanks, we’ve got your request"
          steps={["We check the diary and what your car needs.", `We ring you on ${f.phone} to agree a time.`, "You bring the car in, and we agree the price before any work starts."]}
          actions={<>
            {info.whatsapp && <a className="ac-wa" href={waLink(info, sent)} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={18} /> Send it on WhatsApp too</a>}
            <Link className="ph-outline" href={site.href(pagePath())}>Back to Autocare</Link>
          </>}>
          Your day isn’t booked until we’ve spoken to you.
        </SentPanel>
      </div>
    );
  }

  return (
    <div className="wrap">
      <form className="ac-book" onSubmit={submit}>
        <div>
          <Crumb here="Book in" />
          <h1>Book your car in</h1>
          <p className="ac-lead">It takes about a minute. We’ll ring you to confirm the time and price.</p>
          <fieldset>
            <legend>Your reg</legend>
            <div className="ac-plate"><span aria-hidden="true">UK</span>
              <input ref={plate} required maxLength={9} value={f.reg} onChange={(e) => { look.forget(); set("reg")(e); }}
                onKeyDown={(e) => { if (e.key === "Enter" && look.on) { e.preventDefault(); if (f.reg.trim() && !look.busy && !look.car) void look.find(); } }} placeholder="YOUR REG" aria-label="Registration" autoComplete="off" />
            </div>
            {look.on && !look.car && <button type="button" className="ph-solid ac-find-car" disabled={look.busy || !f.reg.trim()} onClick={() => void look.find()}>Find my car</button>}
            <FoundCar at={look} onNo={() => { look.forget(); plate.current?.focus(); plate.current?.select(); }} />
          </fieldset>
          <fieldset ref={work}>
            <legend>What would you like done?</legend>
            {car && <Suggestions car={car} chosen={chosen} onPick={pick} />}
            {!!car?.suggestions.length && <h3 className="ac-else">Anything else?</h3>}
            <div className="ac-pills">
              {pills.map((id) => (
                <label key={id}>
                  <input type="checkbox" checked={chosen.includes(id)} onChange={(e) => pick(id, e.target.checked)} />
                  {serviceName(id)}
                </label>
              ))}
            </div>
            {every.filter(listed).length > pills.length || all ? <button type="button" className="ac-link" onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show every service"}</button> : null}
          </fieldset>
          <fieldset>
            <legend>Which day suits you?</legend>
            <div className="ac-pills">
              {days.map((d) => (
                <label key={d} className="day">
                  <input type="radio" name="day" checked={d === day} onChange={() => setChoice(d)} />
                  <small>{say(d, { weekday: "short" })}</small>{say(d, { day: "numeric", month: "short" })}
                </label>
              ))}
              <label className="day"><input type="radio" name="day" checked={day === "any"} onChange={() => setChoice("any")} />Any day</label>
            </div>
            {day !== "any" && (
              <div className="ac-pills">
                {["morning", "afternoon"].map((t) => (
                  <label key={t}><input type="radio" name="time" checked={time === t} onChange={() => setTime(t)} />{t === "morning" ? "Morning" : "Afternoon"}</label>
                ))}
              </div>
            )}
          </fieldset>
          <fieldset>
            <legend>Your details</legend>
            <div className="ac-fields">
              <label className="full">Name<input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
              <label>Phone<input required type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} /></label>
              <label>Email<input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
              <label className="full">Anything we should know? (optional)<textarea rows={3} value={f.notes} onChange={set("notes")} /></label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Photos (optional)</legend>
            <p className="ac-lead">Show us the damage or the whole car. Up to {MAX_PHOTOS}.</p>
            <div className="ac-photos">
              {photos.map((src, i) => (
                <div key={i}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Photo ${i + 1} of your car`} />
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => { setPhotos((p) => p.filter((_, j) => j !== i)); setPhotoNote(""); }}>×</button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && <button type="button" className="add" onClick={() => file.current?.click()}><span aria-hidden="true">+</span>{photos.length ? "Add more" : "Add photos"}</button>}
            </div>
            <input ref={file} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
            {photoNote && <p role="status">{photoNote}</p>}
          </fieldset>
        </div>
        <aside className="ac-sum">
          <h2 className="ph-h3">Your booking</h2>
          <dl>
            <div><dt>Car</dt><dd>{car && <>{car.name}<br /></>}{f.reg.trim().toUpperCase() || "Add your reg"}</dd></div>
            <div><dt>Work</dt><dd>{jobs || "Pick at least one"}</dd></div>
            <div><dt>When</dt><dd>{when}</dd></div>
            <div><dt>Price</dt><dd>Agreed with you before we start</dd></div>
          </dl>
          {error && <p className="ac-msg" role="alert">{error}</p>}
          <button className="ph-solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send booking request"}</button>
          {info.whatsapp && <a className="ac-wa" href={waLink(info, summary(true))} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={20} /> Send on WhatsApp instead</a>}
          <p className="note">Nothing to pay now.</p>
        </aside>
      </form>
    </div>
  );
}
