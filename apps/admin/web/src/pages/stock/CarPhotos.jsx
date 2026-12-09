import { useEffect, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Star, Trash2, X } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Button, Card, Field, Select, useAction, useLoad, useToast } from "../../components/ui.jsx";
import { useApp } from "../../context.js";

export const photoUrl = (id, size = "thumb") => `/admin/api/photos/${id}/${size}`;

// The car's main photo as a small square, or nothing when it has none.
export function CarThumb({ car, size = 44, radius = 8 }) {
  if (!car?.photo_id) return null;
  return (
    <img src={photoUrl(car.photo_id)} alt="" loading="lazy" width={size} height={size}
      style={{ width: size, height: size, objectFit: "cover", borderRadius: radius, flex: "none", background: "var(--panel-2)" }} />
  );
}

// Photos tab: upload (several at once, or the phone camera), label, pick the main one, delete.
export default function CarPhotos({ car }) {
  const { version, refresh } = useApp();
  const load = useLoad(() => api.get(`/admin/api/cars/${car.id}/photos`), [car.id, version]);
  const [label, setLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [view, setView] = useState(null); // index of the photo shown large
  const [upload, uploading] = useAction();
  const [change, changing] = useAction();
  const toast = useToast();
  const photos = load.data?.photos || [];
  const labels = load.data?.labels || [];

  const send = async (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    fd.append("label", label);
    const res = await upload(() => api.post(`/admin/api/cars/${car.id}/photos`, fd));
    if (res) { load.reload(); refresh(); }
  };

  const patch = async (p, body) => {
    const res = await change(() => api.patch(`/admin/api/photos/${p.id}`, body), { quiet: true });
    if (res) { load.reload(); if (body.main || body.label === "Main") refresh(); }
  };

  const remove = async (p) => {
    if (!window.confirm(`Delete this ${p.label.toLowerCase()} photo? This can't be undone.`)) return;
    const res = await change(() => api.del(`/admin/api/photos/${p.id}`), { quiet: true });
    if (res) { toast("success", "Photo deleted."); setView(null); load.reload(); refresh(); }
  };

  return (
    <Card title="Photos" icon={Camera}>
      <style>{PHOTO_CSS}</style>
      <div className="stack">
        <div className="row" style={{ alignItems: "flex-end", gap: 10 }}>
          <div style={{ width: 200, maxWidth: "100%" }}>
            <Field variant="line" label="Label new photos as">
              <Select value={label} onChange={setLabel} aria-label="Label for new photos"
                options={[{ value: "", label: photos.length ? "Other" : "Main" }, ...labels.map((l) => ({ value: l, label: l }))]} />
            </Field>
          </div>
          <label className="btn btn-secondary btn-sm cp-camera">
            <Camera size={16} /> <span>Take photo</span>
            <input type="file" accept="image/*" capture="environment" disabled={uploading}
              onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
        <label className={`dropzone ${dragOver ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); send(e.dataTransfer.files); }}>
          <input type="file" accept="image/*" multiple disabled={uploading}
            onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
          <ImagePlus size={22} />
          <span>{uploading ? "Uploading and shrinking…" : "Drop photos here, or tap to choose"}</span>
        </label>

        {load.error && <Alert tone="error">{load.error.message}</Alert>}
        {load.data && photos.length === 0 && (
          <p className="small muted">No photos yet. The first one you add becomes the main photo.</p>
        )}
        <div className="cp-grid">
          {photos.map((p, i) => (
            <figure key={p.id} className={`cp-item${p.is_main ? " is-main" : ""}`}>
              <button type="button" className="cp-img" onClick={() => setView(i)} aria-label={`View ${p.label} photo`}>
                <img src={photoUrl(p.id)} alt={`${car.reg || "Car"} ${p.label}`} loading="lazy" />
                {p.is_main && <span className="cp-main"><Star size={12} fill="currentColor" /> Main</span>}
              </button>
              <figcaption>
                <select className="input cp-label" aria-label="Photo label" value={p.label} disabled={changing}
                  onChange={(e) => patch(p, { label: e.target.value })}>
                  {labels.map((l) => <option key={l}>{l}</option>)}
                </select>
                <div className="cp-acts">
                  {!p.is_main && (
                    <button type="button" className="icon-btn" title="Make main photo" aria-label="Make main photo"
                      disabled={changing} onClick={() => patch(p, { main: true })}><Star size={15} /></button>
                  )}
                  <button type="button" className="icon-btn" title="Delete photo" aria-label="Delete photo"
                    disabled={changing} onClick={() => remove(p)}><Trash2 size={15} /></button>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
        {photos.length === 0 && load.loading && <p className="small muted">Loading…</p>}
      </div>
      {view !== null && photos[view] && (
        <Viewer photos={photos} index={view} onIndex={setView} onClose={() => setView(null)}
          onMain={(p) => patch(p, { main: true })} busy={changing} />
      )}
    </Card>
  );
}

function Viewer({ photos, index, onIndex, onClose, onMain, busy }) {
  const p = photos[index];
  const go = (d) => onIndex((index + d + photos.length) % photos.length);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <div className="cp-view" role="dialog" aria-modal="true" aria-label={`${p.label} photo`} onClick={onClose}>
      <div className="cp-view-in" onClick={(e) => e.stopPropagation()}>
        <img src={photoUrl(p.id, "full")} alt={p.label} />
        <div className="cp-view-bar">
          <span>{p.label}{p.is_main ? " · Main photo" : ""} · {index + 1} of {photos.length}</span>
          <div className="row" style={{ gap: 6 }}>
            {!p.is_main && <Button size="sm" icon={Star} busy={busy} onClick={() => onMain(p)}>Make main</Button>}
            <a className="btn btn-sm btn-ghost" href={photoUrl(p.id, "full")} download={`${p.label}.jpg`}>Download</a>
          </div>
        </div>
        {photos.length > 1 && (
          <>
            <button type="button" className="cp-nav cp-prev" aria-label="Previous photo" onClick={() => go(-1)}><ChevronLeft size={22} /></button>
            <button type="button" className="cp-nav cp-next" aria-label="Next photo" onClick={() => go(1)}><ChevronRight size={22} /></button>
          </>
        )}
        <button type="button" className="cp-nav cp-close" aria-label="Close" onClick={onClose}><X size={20} /></button>
      </div>
    </div>
  );
}

const PHOTO_CSS = `
  .cp-camera { position: relative; overflow: hidden; cursor: pointer; }
  .cp-camera input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
  .cp-item { margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .cp-img { position: relative; padding: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
    aspect-ratio: 4 / 3; background: var(--panel-2); cursor: zoom-in; }
  .cp-item.is-main .cp-img { border: 2px solid var(--primary); }
  .cp-img img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .2s; }
  .cp-img:hover img { transform: scale(1.03); }
  .cp-main { position: absolute; left: 6px; top: 6px; display: inline-flex; align-items: center; gap: 3px;
    background: rgba(0,0,0,.65); color: #fff; font-size: 11.5px; font-weight: 600; padding: 2px 7px; border-radius: 99px; }
  .cp-item figcaption { display: flex; align-items: center; gap: 4px; }
  .cp-label { flex: 1; min-width: 0; height: 32px; padding: 2px 8px; font-size: 13px; }
  .cp-acts { display: flex; gap: 2px; }
  .cp-view { position: fixed; inset: 0; z-index: 1000; background: rgba(8,12,20,.88); display: grid; place-items: center; padding: 24px; }
  .cp-view-in { position: relative; max-width: min(1200px, 100%); max-height: 100%; display: flex; flex-direction: column; gap: 10px; }
  .cp-view-in img { max-width: 100%; max-height: calc(100vh - 120px); object-fit: contain; border-radius: 8px; background: #000; }
  .cp-view-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: #fff; font-size: 14px; flex-wrap: wrap; }
  .cp-view-bar .btn-ghost { color: #fff; }
  .cp-nav { position: absolute; width: 40px; height: 40px; border-radius: 99px; border: 0; background: rgba(255,255,255,.9);
    display: grid; place-items: center; cursor: pointer; color: #111; }
  .cp-prev { left: 8px; top: calc(50% - 40px); }
  .cp-next { right: 8px; top: calc(50% - 40px); }
  .cp-close { right: 8px; top: 8px; }
`;
