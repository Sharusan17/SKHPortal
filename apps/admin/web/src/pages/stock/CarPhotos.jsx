import { useEffect, useRef, useState } from "react";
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

// Photos tab: upload (several at once, or the phone camera), label, put in order, pick the main one,
// delete. The first photo is the main one, and the website shows them in this order.
export default function CarPhotos({ car }) {
  const { version, refresh } = useApp();
  const load = useLoad(() => api.get(`/admin/api/cars/${car.id}/photos`), [car.id, version]);
  const [label, setLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [view, setView] = useState(null); // index of the photo shown large
  const [upload, uploading] = useAction();
  const [change, changing] = useAction();
  const toast = useToast();
  const [order, setOrder] = useState(null); // ids in their new order, shown while it saves
  const [drag, setDrag] = useState(null); // the photo being dragged
  const [over, setOver] = useState(null); // and the one it's over
  const moved = useRef(null); // the arrow just used, so the keyboard stays on it
  const grid = useRef(null);
  const dragged = useRef(false); // this press moved, so it isn't a click
  useEffect(() => { setOrder(null); }, [load.data]);
  const saved = load.data?.photos || [];
  const photos = order ? [...saved].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : saved;
  useEffect(() => {
    if (!moved.current) return;
    const { id, dir } = moved.current;
    const arrows = [...(grid.current?.querySelectorAll(`[data-photo="${id}"] .cp-move`) || [])];
    (arrows.find((b) => b.dataset.dir === String(dir)) || arrows[0])?.focus();
    moved.current = null;
  }, [order]);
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

  // Put photo `id` where photo number `to` is.
  const move = async (id, to) => {
    const ids = photos.map((p) => p.id);
    const from = ids.indexOf(id);
    if (changing || uploading || from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setOrder(ids);
    const res = await change(() => api.put(`/admin/api/cars/${car.id}/photos/order`, { ids }), { quiet: true });
    if (!res) { setOrder(null); load.reload(); return; }
    load.reload();
    if (from === 0 || to === 0) refresh(); // a new main photo
  };

  // Dragging with a mouse (a finger scrolls the page, so phones use the arrows). Browsers' own drag
  // and drop doesn't start from inside a button everywhere, so this follows the pointer itself.
  const startDrag = (e, id) => {
    dragged.current = false;
    if (e.pointerType === "touch" || e.button !== 0 || photos.length < 2) return;
    const { clientX: x, clientY: y } = e;
    let to = null;
    const onMove = (ev) => {
      if (!dragged.current && Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return;
      dragged.current = true;
      setDrag(id);
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-photo]");
      to = hit && grid.current?.contains(hit) ? Number(hit.dataset.photo) : null;
      setOver(to);
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey);
      setDrag(null);
      setOver(null);
    };
    const onUp = () => { stop(); if (to !== null && to !== id) move(id, photos.findIndex((p) => p.id === to)); };
    const onKey = (ev) => { if (ev.key === "Escape") stop(); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey);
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
        {photos.length > 1 && (
          <p className="small muted">Drag photos into order, or use the arrows. The first one is the main photo.</p>
        )}
        <div className={`cp-grid${drag !== null ? " is-dragging" : ""}`} ref={grid}>
          {photos.map((p, i) => (
            <figure key={p.id} data-photo={p.id}
              className={`cp-item${(order ? i === 0 : p.is_main) ? " is-main" : ""}${drag === p.id ? " is-drag" : ""}${over === p.id && drag !== p.id ? " is-over" : ""}`}>
              <div className="cp-frame">
              <button type="button" className="cp-img" onPointerDown={(e) => startDrag(e, p.id)}
                onClick={(e) => { if (e.detail === 0 || !dragged.current) setView(i); }} aria-label={`View ${p.label} photo`}>
                <img src={photoUrl(p.id)} alt={`${car.reg || "Car"} ${p.label}`} loading="lazy" draggable={false} />
                {(order ? i === 0 : p.is_main) && <span className="cp-main"><Star size={12} fill="currentColor" /> Main</span>}
              </button>
              {i > 0 && (
                <button type="button" className="cp-move cp-move-l" data-dir="-1" aria-disabled={changing} title="Move earlier" aria-label={`Move ${p.label} photo earlier, now ${i + 1} of ${photos.length}`}
                  onClick={() => { moved.current = { id: p.id, dir: -1 }; move(p.id, i - 1); }}><ChevronLeft size={18} /></button>
              )}
              {i < photos.length - 1 && (
                <button type="button" className="cp-move cp-move-r" data-dir="1" aria-disabled={changing} title="Move later" aria-label={`Move ${p.label} photo later, now ${i + 1} of ${photos.length}`}
                  onClick={() => { moved.current = { id: p.id, dir: 1 }; move(p.id, i + 1); }}><ChevronRight size={18} /></button>
              )}
              </div>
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
  @media (max-width: 640px) { .cp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .cp-item { min-width: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .cp-frame { position: relative; display: grid; }
  .cp-img { position: relative; padding: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
    aspect-ratio: 4 / 3; background: var(--panel-2); cursor: zoom-in; }
  .cp-item.is-main .cp-img { border: 2px solid var(--primary); }
  .cp-img img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .2s; }
  .cp-img:hover img { transform: scale(1.03); }
  .cp-grid.is-dragging, .cp-grid.is-dragging * { cursor: grabbing; user-select: none; }
  .cp-item.is-drag { opacity: .4; }
  .cp-item.is-over .cp-img { outline: 3px solid var(--primary); outline-offset: 2px; }
  .cp-move { position: absolute; bottom: 6px; width: 36px; height: 36px; border: 0; border-radius: 99px; background: rgba(0,0,0,.65); color: #fff;
    display: grid; place-items: center; cursor: pointer; }
  .cp-move:hover { background: #000; }
  .cp-move[aria-disabled="true"] { opacity: .5; cursor: progress; }
  .cp-move:focus-visible { outline: 3px solid var(--primary); outline-offset: 1px; }
  .cp-move-l { left: 6px; }
  .cp-move-r { right: 6px; }
  @media (pointer: coarse) { .cp-move { width: 44px; height: 44px; } }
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
