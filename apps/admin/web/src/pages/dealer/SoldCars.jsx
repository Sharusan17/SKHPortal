import { BadgeCheck, ExternalLink, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Badge, Button, Card, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { plural } from "../../format.js";
import { navigate } from "../../router.js";

export const SOLD_CARS = "/admin/api/dealer/sold-cars";
export const SOLD_PHOTOS = `${SOLD_CARS}/photos`;

// Cars shown on the website as sold and nowhere else: they're kept apart from the Stock Book, so they
// never count in stock, sales, profit, VAT, jobs or reminders. There's no price to fill in.
// This list is at the bottom of the Stock page; new ones come from Add a car or a stock car's page.
// Each opens on its own page (SoldCarPage).
export default function SoldCars() {
  const { version } = useApp();
  const load = useLoad(() => api.get(SOLD_CARS), [version]);
  const [act, busy] = useAction();
  const d = load.data;
  const cars = d?.cars || [];
  const done = (res) => { if (res) load.reload(); };

  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.title}? It comes off the website and its photos go too. This can't be undone.`)) return;
    done(await act(() => api.del(`${SOLD_CARS}/${c.id}`)));
  };

  if (!cars.length && !load.error) return null;
  return (
    <Card title="Sold cars on display" icon={BadgeCheck}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>
          These only show on the website, and never count in your stock, sales, VAT, jobs or MOT reminders. To add one, use
          Add a car and pick Display as sold.
        </p>
        {load.error && <Alert tone="error">{load.error.message}</Alert>}
        {d && !d.ready && <Alert tone="warning">The website's stock tables aren't in this database, so cars can be saved here but not shown.</Alert>}
        {cars.length > 0 && (
          <ul className="sd-list">
            {cars.map((c) => (
              <li key={c.id}>
                {c.photos[0] ? <img src={`${SOLD_PHOTOS}/${c.photos[0]}/thumb`} alt="" loading="lazy" /> : <span className="sd-none">No photo</span>}
                <div className="sd-text">
                  <strong><a className="row-link" href={`/admin/sold-car/${c.id}`}>{c.title}</a></strong>
                  <span className="small muted">{[c.year, plural(c.photos.length, "photo")].filter(Boolean).join(" · ")}</span>
                  <span>{c.showing ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="gray">Hidden</Badge>}</span>
                </div>
                <div className="sd-acts">
                  <Button size="sm" icon={Pencil} onClick={() => navigate(`/admin/sold-car/${c.id}`)}>Edit</Button>
                  {c.showing
                    ? <Button size="sm" variant="ghost" icon={EyeOff} disabled={busy} onClick={async () => done(await act(() => api.post(`${SOLD_CARS}/${c.id}/hide`, {})))}>Hide</Button>
                    : <Button size="sm" variant="ghost" icon={Eye} disabled={busy || !d.ready} onClick={async () => done(await act(() => api.post(`${SOLD_CARS}/${c.id}/show`, {})))}>Show</Button>}
                  {c.url && <a className="btn btn-ghost btn-sm" href={c.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /><span>View</span></a>}
                  <Button size="sm" variant="ghost" icon={Trash2} disabled={busy} aria-label={`Delete ${c.title}`} onClick={() => remove(c)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <style>{CSS}</style>
    </Card>
  );
}

const CSS = `
  .sd-list { list-style: none; margin: 0; padding: 0; display: grid; }
  .sd-list li { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid var(--border, #e3e7ea); }
  .sd-list img, .sd-none { width: 96px; height: 72px; object-fit: cover; border-radius: 8px; flex: none; background: var(--panel-2); }
  .sd-none { display: grid; place-items: center; font-size: 12px; color: var(--muted); }
  .sd-text { display: grid; gap: 3px; flex: 1 1 170px; min-width: 0; justify-items: start; }
  .sd-text .row-link { font-weight: inherit; }
  .sd-acts { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
`;
