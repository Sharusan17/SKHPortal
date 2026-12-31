import { useState } from "react";
import { ArrowLeft, EyeOff, Loader2, Trash2 } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Badge, Button, Tabs, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { navigate } from "../../router.js";
import CarListing from "../stock/CarListing.jsx";
import { CAR_PAGE_CSS } from "../stock/CarPanel.jsx";
import CarPhotos from "../stock/CarPhotos.jsx";
import { SOLD_CARS, SOLD_PHOTOS } from "./SoldCars.jsx";

const TABS = [{ id: "website", label: "Website" }, { id: "photos", label: "Photos" }];
const back = () => { navigate("/admin/stock"); };

// A display-as-sold car on its own page (/admin/sold-car/<id>): a stock car's Website and Photos tabs, and
// nothing about money, as it's only on the website.
export default function SoldCarPage({ soldId }) {
  const { version, refresh } = useApp();
  const at = `${SOLD_CARS}/${soldId}`;
  const load = useLoad(() => api.get(`${at}/listing`), [at, version]);
  const [tab, setTab] = useState("website");
  const [act, busy] = useAction();
  const car = load.data;

  if (!car && load.error) {
    return (
      <div className="stack">
        <Alert tone="warning" title="Car not found">{load.error.message}</Alert>
        <div><Button onClick={back}>Back to Stock Book</Button></div>
      </div>
    );
  }
  if (!car) return <div className="muted"><Loader2 size={18} className="spin" /></div>;

  const hide = async () => {
    if (!window.confirm("Take this car off the website?")) return;
    if (await act(() => api.post(`${at}/hide`, {}))) refresh();
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${car.title}? It comes off the website and its photos go too. This can't be undone.`)) return;
    if (await act(() => api.del(at))) { refresh(); back(); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div style={{ minWidth: 0, display: "flex", gap: 16, alignItems: "flex-end" }}>
          {car.photo_id && (
            <button type="button" className="car-hero" onClick={() => setTab("photos")} aria-label="Open photos">
              <img src={`${SOLD_PHOTOS}/${car.photo_id}/full`} alt={`${car.title} main photo`} />
            </button>
          )}
          <div style={{ minWidth: 0 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={back} style={{ marginLeft: -10 }}>
              <ArrowLeft size={16} /> <span>Stock Book</span>
            </button>
            <h1 style={{ marginTop: 4 }}>{car.title}</h1>
            <div className="row" style={{ gap: 8, marginTop: 6 }}>
              <span className="muted">{[car.reg, "Only on the website"].filter(Boolean).join(" · ")}</span>
              {car.published ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="gray">Hidden</Badge>}
            </div>
          </div>
        </div>
        <div className="page-actions">
          {car.published && <Button icon={EyeOff} disabled={busy} onClick={hide}>Hide</Button>}
          <Button variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Delete car</Button>
        </div>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "website"
        ? <CarListing car={car} display={at} onPhotos={() => setTab("photos")} />
        : <CarPhotos car={car} at={at} photosAt={SOLD_PHOTOS} />}
      <style>{CAR_PAGE_CSS}</style>
    </div>
  );
}
