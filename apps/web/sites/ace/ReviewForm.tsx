"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { sendReview, type Review } from "@/shared/lib/api";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { useOffered } from "./autocare/parts";

const MAX = 600;
const WHO: [Review["area"], string, string][] = [["motors", "Prestige Motors", "I bought or sold a car"], ["autocare", "Autocare", "I had work done on my car"]];

/** "Leave us a review": the customer's own stars and words, which wait in the dealer kit until they are put on the website. */
export default function ReviewForm({ start }: { start?: Review["area"] }) {
  const site = useSite();
  const { phone, tel } = useSettings();
  const { groups } = useOffered();
  const [area, setArea] = useState<Review["area"] | "">(start ?? "");
  const [stars, setStars] = useState(0);
  const [f, setF] = useState({ service: "", text: "", name: "", contact: "", website: "" });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => { setError(""); setF((s) => ({ ...s, [k]: e.target.value })); };

  function stop(message: string, name?: string) {
    setError(message);
    if (name) form.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!area) return stop("Pick who you used.", "area");
    if (!stars) return stop("Pick your stars.", "stars");
    if (f.text.trim().length < 10) return stop("Write a few words about how it went.", "text");
    if (!f.name.trim()) return stop("Add the name to show with your review.", "name");
    if (!f.contact.trim()) return stop("Add your phone number or email.", "contact");
    if (!agreed) return stop("Tick the box so we can show your review.", "agreed");
    setBusy(true);
    setError("");
    try {
      const problem = await sendReview(site, { ...f, area, stars, agreed });
      if (problem) return setError(problem);
      setSent(true);
      window.scrollTo(0, 0);
    } catch {
      setError(`That didn’t send. Please try again, or call us on ${phone}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="wrap lr lr-sent" role="status">
        <h1>Thank you</h1>
        <p>We’ve got your review. We check each one is from a customer before it goes on the website.</p>
        <Link className="ph-solid" href={site.href()}>Go to our home page</Link>
      </div>
    );
  }

  return (
    <div className="wrap lr">
      <h1>How did we do?</h1>
      <p className="lr-lead">Tell us honestly, good or bad. It takes about a minute.</p>
      <form ref={form} onSubmit={submit} noValidate>
        <fieldset>
          <legend>Who did you use?</legend>
          <div className="lr-who">
            {WHO.map(([id, name, what]) => (
              <label key={id}><input type="radio" name="area" checked={area === id} onChange={() => { setArea(id); setError(""); }} /><strong>{name}</strong><span>{what}</span></label>
            ))}
          </div>
        </fieldset>
        {area === "autocare" && (
          <label className="lr-field">What did we do? (optional)
            <select name="service" value={f.service} onChange={set("service")}>
              <option value="">Pick a service</option>
              {groups.map((g) => <optgroup key={g.id} label={g.name}>{g.items.map((i) => <option key={i.id}>{i.name}</option>)}</optgroup>)}
            </select>
          </label>
        )}
        <fieldset>
          <legend>Your stars</legend>
          <div className="lr-stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={n <= stars ? "on" : ""}>
                <input type="radio" name="stars" checked={stars === n} onChange={() => { setStars(n); setError(""); }} aria-label={`${n} star${n === 1 ? "" : "s"}`} />
                <span aria-hidden="true">★</span>
              </label>
            ))}
            <output>{stars ? `${stars} out of 5` : "Tap a star"}</output>
          </div>
        </fieldset>
        <label className="lr-field">Your review
          <textarea name="text" rows={5} maxLength={MAX} value={f.text} onChange={set("text")} placeholder="What went well? What could have been better?" />
          <small>{f.text.length} of {MAX} characters</small>
        </label>
        <div className="lr-two">
          <label className="lr-field">Name to show
            <input name="name" maxLength={60} autoComplete="name" value={f.name} onChange={set("name")} />
            <small>First name is enough.</small>
          </label>
          <label className="lr-field">Phone or email
            <input name="contact" maxLength={120} value={f.contact} onChange={set("contact")} />
            <small>Only for us to check you’re a customer. Never shown.</small>
          </label>
        </div>
        <label className="lr-trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label>
        <label className="lr-agree">
          <input type="checkbox" name="agreed" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setError(""); }} />
          <span>You can show my review and this name on the ACE website.</span>
        </label>
        {error && <p className="lr-error" role="alert">{error}</p>}
        <button className="ph-solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send my review"}</button>
        <p className="lr-note">Changed your mind later? Call us on <a href={tel}>{phone}</a> and we’ll take it down.</p>
      </form>
    </div>
  );
}
