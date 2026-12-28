import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, ChevronLeft, ChevronRight, ExternalLink, Globe, KeyRound, LogOut, Moon, Search, Sun } from "lucide-react";
import { api, signOut } from "../api.js";
import { brandOf, currentTheme, setTheme } from "../brand.js";
import { Alert, Button, PageHeader, useLoad } from "../components/ui.jsx";
import PasswordDialog from "../components/PasswordDialog.jsx";
import { AppCtx } from "../context.js";
import { plural } from "../format.js";
import { currentPage, interceptLinks } from "../router.js";
import CarPhotos, { photoUrl } from "./stock/CarPhotos.jsx";

const carFromAddress = () => Number(currentPage().match(/^photos\/(\d+)$/)?.[1]) || null;

// All a marketer sees: the unsold cars by name, and the photos of the one they choose. The server
// refuses them everything else, so nothing here may load the rest of the admin's data.
export default function MarketerPage({ me, site, children }) {
  const [carId, setCarId] = useState(carFromAddress);
  const [version, setVersion] = useState(0);
  const [password, setPassword] = useState(false);
  const [find, setFind] = useState("");
  const [theme, setMode] = useState(currentTheme);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const on = () => { setCarId(carFromAddress()); window.scrollTo(0, 0); };
    window.addEventListener("popstate", on);
    const stop = interceptLinks();
    return () => { window.removeEventListener("popstate", on); stop(); };
  }, []);
  const load = useLoad(() => api.get("/admin/api/photo-cars"), [version, carId]);
  const ctx = useMemo(() => ({ me, site, isAdmin: false, version, refresh }), [me, site, version, refresh]);
  const cars = load.data?.cars;
  const car = carId && cars?.find((c) => c.id === carId);
  // The list puts cars needing photos first, so it changes as photos go up. Next follows the order
  // the list had when a car was opened from it, or cars would be skipped.
  const order = useRef([]);
  if (cars && (!carId || !order.current.length)) order.current = cars.map((c) => c.id);
  const nextCar = car && order.current.slice(order.current.indexOf(car.id) + 1).map((id) => cars.find((c) => c.id === id)).find(Boolean);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (cars || []).filter((c) => words.every((w) => `${c.name} ${c.reg || ""}`.toLowerCase().includes(w)));
  const logo = brandOf(site.business);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <AppCtx.Provider value={ctx}>
      <style>{CSS}</style>
      <header className="mk-top">
        <a href="/admin/photos" className="mk-logo" aria-label="Car photos">
          {logo ? <img src={(theme === "light" && logo.logoLight) || logo.logo} alt="" width={logo.width} height={logo.height} /> : <strong>{site.title}</strong>}
        </a>
        <span className="mk-me">{me.name}</span>
        {site.business === "ace" && (
          <button type="button" className="icon-square" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}
            onClick={() => { setTheme(next); setMode(next); }}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
        )}
        <button type="button" className="icon-square" aria-label="Change password" title="Change password" onClick={() => setPassword(true)}>
          <KeyRound size={18} />
        </button>
        <Button icon={LogOut} onClick={signOut}>Sign out</Button>
      </header>
      {children}
      <main className="main mk-main">
        {load.error && <Alert tone="error">{load.error.message}</Alert>}
        {!cars && !load.error && <p className="muted">Loading…</p>}
        {cars && !carId && (
          <>
            <PageHeader title="Car photos" subtitle="Cars that still need photos come first"
              actions={cars.length > 1 && (
                <label className="search mk-find">
                  <Search size={16} aria-hidden="true" />
                  <input type="search" placeholder="Search by car name" aria-label="Search by car name" value={find} onChange={(e) => setFind(e.target.value)} />
                </label>
              )} />
            {cars.length > 0 && shown.length === 0 && <p className="muted">No car matches “{find}”.</p>}
            {cars.length === 0 && <p className="muted">There are no unsold cars at the moment.</p>}
            <div className="mk-cars">
              {shown.map((c) => (
                <a key={c.id} href={`/admin/photos/${c.id}`} className="mk-car">
                  <span className="mk-pic">
                    {c.photo_id ? <img src={photoUrl(c.photo_id)} alt="" loading="lazy" /> : <Camera size={28} aria-hidden="true" />}
                    {c.website && <span className="mk-web"><Globe size={13} aria-hidden="true" /> On the website</span>}
                  </span>
                  <b>{c.name}{c.reg && <span className="muted"> {c.reg}</span>}</b>
                  {c.photos > 0 && !c.missing
                    ? <span className="small mk-ok"><Check size={14} aria-hidden="true" /> {plural(c.photos, "photo")}, every shot done</span>
                    : <span className="small muted">{c.photos ? `${plural(c.photos, "photo")}, ${plural(c.missing, "shot")} to add` : "No photos yet"}</span>}
                </a>
              ))}
            </div>
          </>
        )}
        {cars && carId && (
          <>
            <nav className="mk-nav" aria-label="Cars">
              <a href="/admin/photos" className="mk-back"><ChevronLeft size={18} /> All cars</a>
              {nextCar && <a href={`/admin/photos/${nextCar.id}`} className="mk-back" title={nextCar.name}>Next car <ChevronRight size={18} /></a>}
            </nav>
            {car ? (
              <>
                <PageHeader title={<>{car.name}{car.reg && <span className="muted"> {car.reg}</span>}</>}
                  actions={car.website && <a className="btn btn-secondary" href={car.website} target="_blank" rel="noreferrer"><ExternalLink size={16} /> <span>See it on the website</span></a>} />
                <CarPhotos key={car.id} car={{ id: car.id, reg: car.name }} />
              </>
            ) : <Alert tone="info">That car has been sold or removed. Choose another one.</Alert>}
          </>
        )}
      </main>
      {password && <PasswordDialog me={me} onClose={() => setPassword(false)} />}
    </AppCtx.Provider>
  );
}

const CSS = `
  .mk-top { display: flex; align-items: center; gap: 10px; padding: 12px 32px; background: var(--surface, #fff); border-bottom: 1px solid var(--border); }
  [data-theme] .mk-top { padding-inline: 24px; }
  [data-business="skh"] .mk-top { background: #111; border-color: #111; } /* its logo is silver and white, drawn for black */
  [data-business="skh"] .mk-me { color: #B8BCC2; }
  .mk-logo { margin-right: auto; display: flex; color: inherit; border-radius: 8px; }
  .mk-logo img { height: 40px; width: auto; display: block; }
  .mk-me { color: var(--muted); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mk-main { margin: 0 auto; }
  .mk-cars { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 20px; }
  .mk-car { display: flex; flex-direction: column; gap: 4px; color: inherit; text-decoration: none; border-radius: 12px; min-width: 0; }
  .mk-car b { overflow-wrap: anywhere; }
  .mk-car:focus-visible, .mk-back:focus-visible, .mk-logo:focus-visible { outline: 3px solid var(--primary); outline-offset: 3px; }
  .mk-web { position: absolute; left: 8px; bottom: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 99px;
    background: rgba(0,0,0,.72); color: #fff; font-size: 12px; font-weight: 600; }
  .mk-ok { display: inline-flex; align-items: center; gap: 4px; color: var(--green, #157A3E); }
  .mk-find { width: 280px; max-width: 100%; }
  .mk-nav { display: flex; justify-content: space-between; gap: 12px; }
  .mk-pic { position: relative; aspect-ratio: 4 / 3; margin-bottom: 6px; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; display: grid; place-items: center;
    background: var(--panel-2); color: var(--muted); }
  .mk-pic img { width: 100%; height: 100%; object-fit: cover; }
  .mk-car:hover .mk-pic { border-color: var(--primary); }
  .mk-back { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin: -12px 0 4px; white-space: nowrap; color: inherit; font-weight: 600; text-decoration: none; }
  .mk-back:hover { text-decoration: underline; }
  @media (max-width: 640px) {
    .mk-top, [data-theme] .mk-top { padding: 10px 16px; } .mk-me { display: none; }
    .mk-cars { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  }
`;
