"use client";

import { useRef, useState } from "react";
import { createEnquiry } from "@/lib/api";
import { useAce } from "@/components/AceSettingsProvider";
import { waLink } from "@/lib/ace-settings";
import SentPanel from "@/components/SentPanel";

type CarOption = { id: string; slug: string; label: string };
type Mode = "sell" | "partex";

const MAX_PHOTOS = 6;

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

export default function ValuationForm({ cars, preselect }: { cars: CarOption[]; preselect: string }) {
  const ace = useAce();
  const ACE_PHONE = ace.phone;
  const waWithText = (t: string) => waLink(ace, t);
  const initialCar = cars.find((c) => c.slug === preselect);
  const [mode, setMode] = useState<Mode>(initialCar ? "partex" : "sell");
  const [f, setF] = useState({
    reg: "", mileage: "", makeModel: "", notes: "", finance: "No", service: "", keys: "",
    target: initialCar?.id ?? "", targetText: "",
    name: "", phone: "", email: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoNote, setPhotoNote] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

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

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const targetLabel = cars.find((c) => c.id === f.target)?.label ?? f.targetText;

  // forWhatsApp: the chat can't carry the photos, so ask the customer to send them there instead.
  function summary(forWhatsApp = false) {
    const lines = [
      mode === "sell" ? "Valuation request: Sell My Car" : "Valuation request: Part Exchange",
      `Reg: ${f.reg.toUpperCase()}`,
      `Mileage: ${f.mileage}`,
      f.makeModel && `Car: ${f.makeModel}`,
      `Service history: ${f.service}`,
      `Keys: ${f.keys}`,
      `Outstanding finance: ${f.finance}`,
      mode === "partex" && `Against: ${targetLabel || "not chosen yet"}`,
      f.notes && `Notes: ${f.notes}`,
      `Name: ${f.name}`,
      `Phone: ${f.phone}`,
      photos.length > 0 && (forWhatsApp ? "Photos: I'll send them in this chat" : `Photos: ${photos.length} attached`),
    ];
    return lines.filter(Boolean).join("\n");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const message = summary();
    try {
      await createEnquiry({
        name: f.name,
        email: f.email,
        phone: f.phone,
        division: "valuation",
        message,
        vehicleId: mode === "partex" && f.target ? f.target : undefined,
        photos: photos.length ? photos : undefined,
      });
      setSent(message);
    } catch {
      setError(`Something went wrong. Please try again, send it on WhatsApp, or call us on ${ACE_PHONE}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="ap-card">
        <SentPanel
          title={`Thanks, ${f.name.split(" ")[0] || "we've got it"}`}
          steps={[
            "We look over your car's details" + (photos.length ? " and photos." : "."),
            `We call you on ${f.phone} with a valuation, usually the same day.`,
            mode === "sell" ? "Agree a price and we collect the car and pay you." : "Agree a price and put it towards your next car.",
          ]}
          actions={<>
            <a className="ap-btn wa" href={waWithText(summary(true))} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
            <a className="ap-btn outline" href="/prestige/stock">Browse stock</a>
          </>}
        >
          Your valuation request is in{photos.length > 0 ? `, with ${photos.length} ${photos.length === 1 ? "photo" : "photos"}` : ""}. Want an answer faster? Send it to us on WhatsApp too.
        </SentPanel>
      </div>
    );
  }

  return (
    <form className="ap-card" onSubmit={submit}>
      <h2>Get a free valuation</h2>
      <p>Choose what you’d like to do with your car.</p>

      <div className="ap-choice" role="radiogroup" aria-label="What would you like to do?">
        <label>
          <input type="radio" name="mode" value="sell" checked={mode === "sell"} onChange={() => setMode("sell")} />
          <strong>Sell my car</strong>
          <span>We buy it outright and pay you.</span>
        </label>
        <label>
          <input type="radio" name="mode" value="partex" checked={mode === "partex"} onChange={() => setMode("partex")} />
          <strong>Part exchange</strong>
          <span>Put it towards a car from our stock.</span>
        </label>
      </div>

      <p className="ap-legend">Your car</p>
      <div className="ap-grid">
        <label className="ap-field"><span>Registration</span><input className="upper" required placeholder="AB12 CDE" value={f.reg} onChange={set("reg")} autoComplete="off" /></label>
        <label className="ap-field"><span>Mileage</span><input required inputMode="numeric" placeholder="e.g. 42,000" value={f.mileage} onChange={set("mileage")} /></label>
        <label className="ap-field"><span>Make and model (optional)</span><input placeholder="e.g. BMW 320d M Sport" value={f.makeModel} onChange={set("makeModel")} /></label>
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

      {mode === "partex" && (
        <>
          <p className="ap-legend">The car you want</p>
          {cars.length > 0 ? (
            <label className="ap-field"><span>Part exchange against</span>
              <select value={f.target} onChange={set("target")} required>
                <option value="">Choose a car from our stock…</option>
                {cars.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          ) : (
            <label className="ap-field"><span>Which car are you interested in?</span><input required value={f.targetText} onChange={set("targetText")} placeholder="The car from our stock you'd like" /></label>
          )}
        </>
      )}

      <p className="ap-legend">Your details</p>
      <label className="ap-field"><span>Full name</span><input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Phone</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
        <label className="ap-field"><span>Email</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
      </div>

      {error && <p className="ap-error">{error}</p>}
      <div className="ap-actions">
        <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Get my valuation"}</button>
        <a className="ap-btn wa" href={waWithText(summary(true))} target="_blank" rel="noopener noreferrer">Send on WhatsApp instead</a>
      </div>
      {photos.length > 0 && <p className="ap-hint">On WhatsApp, attach your photos in the chat after the message opens.</p>}
    </form>
  );
}
