import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Button, useLoad, useToast } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { navigate } from "../../router.js";
import { SOLD_CARS } from "./SoldCars.jsx";
import "../stock/add-car.css";

// Show a stock car on the website as sold. It can stay in the stock book, or be swapped for a car that's only
// on the website, which has its own page. What shows is what's on its Website and Photos tabs.
export default function DisplayAsSold({ car, onClose, onKept, onWebsite }) {
  const { refresh } = useApp();
  const load = useLoad(() => api.get(`${SOLD_CARS}/from/${car.id}`), [car.id]);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  if (load.error) return <Alert tone="error">{load.error.message}</Alert>;
  if (!load.data) return <p className="muted">Loading</p>;
  const { why_not: stuck, photos, ...words } = load.data;

  const stay = async () => {
    toast("success", (await api.post(`/admin/api/dealer/listings/${car.id}/show-as-sold`, { on: true })).message);
    onKept();
  };
  const takeOut = async () => {
    if (!window.confirm(`Take ${car.reg || "this car"} out of your stock and show it on the website as sold? Its purchase details, documents and history are deleted, and its cost comes out of your books. This can't be undone.`)) return;
    const copy = await api.post(SOLD_CARS, { ...words, from_car: car.id, photos });
    try {
      toast("success", (await api.post(`/admin/api/cars/${car.id}/display-as-sold/${copy.id}`, {})).message);
    } catch (e) {
      // Not swapped, so the stock car is as it was and the copy goes. If the reply was only lost on the way,
      // the copy is on the website and is all that's left of the car: keep it.
      const now = await api.get(`${SOLD_CARS}/${copy.id}/listing`).catch(() => null);
      if (now && !now.published) await api.del(`${SOLD_CARS}/${copy.id}`).catch(() => {});
      throw e;
    }
    refresh();
    navigate(`/admin/sold-car/${copy.id}`);
  };
  const go = async () => {
    setBusy(true);
    setError("");
    try { await (keep ? stay() : takeOut()); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <div className="stack">
      <div className="ac-choice" role="group" aria-label="What happens to your stock">
        <button type="button" aria-pressed={keep} onClick={() => setKeep(true)}>Keep it in my stock</button>
        <button type="button" aria-pressed={!keep} disabled={stuck.length > 0} onClick={() => setKeep(false)}>Take it out of my stock</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {keep ? "Only the website changes: it shows as sold with no price. Your stock, books, jobs and invoices stay the same, and you can switch it back."
          : "For a car you never really had in stock. Its purchase details, documents and history are deleted. Its website details and photos move to a page of their own."}
        {stuck.length > 0 && ` It can't be taken out of your stock: ${stuck.join(" ")}`}
      </p>
      <p className="small muted" style={{ margin: 0 }}>
        It shows what's saved on its Website and Photos tabs.{" "}
        <button type="button" className="link-btn" onClick={onWebsite}>Check the Website tab</button>
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="row" style={{ justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={BadgeCheck} busy={busy} onClick={go}>Display as sold</Button>
      </div>
    </div>
  );
}
