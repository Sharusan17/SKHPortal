import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarX, ChevronDown, ChevronUp, Clock, ExternalLink, Mail, Megaphone, Monitor, Phone, Plus, RotateCw, Save, Share2, Smartphone, Star, Trash2, Undo2, Wrench,
} from "lucide-react";
import { api } from "../../api.js";
import { useApp } from "../../context.js";
import { AUTOCARE } from "./autocare.js";
import {
  Alert, Button, Card, Field, Input, PageHeader, Segmented, Select, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";

// Website page (opened from the ACE logo in the top bar): what the ACE Prestige Motors website shows,
// with the website itself previewed alongside. Opening hours are picked per day, holiday closures by
// date, and the announcement bar can have a colour and start/end dates. Saving puts it live.

const DAYS = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
];
const SHORT = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
// every half hour from 06:00 to 23:30
const TIMES = Array.from({ length: 36 }, (_, i) => {
  const m = 360 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 ? "30" : "00"}`;
});
const STYLES = [
  { value: "dark", label: "Dark", bg: "#121317", fg: "#fff" },
  { value: "cyan", label: "Cyan", bg: "#2CD4E6", fg: "#06171a" },
  { value: "red", label: "Red", bg: "#E5484D", fg: "#fff" },
];
const ANNOUNCEMENT_MAX = 160;
const REVIEW_MAX = 600; // characters, as in site_settings.py
const REVIEWS_MAX = 30;
const STARS = [5, 4, 3, 2, 1].map((n) => ({ value: n, label: `${n} star${n === 1 ? "" : "s"}` }));

const CONTACT = [
  { key: "phone", label: "Phone", hint: "Numbers, spaces and a + sign only." },
  { key: "email", label: "Email" },
  { key: "whatsapp", label: "WhatsApp", hint: "The number customers message." },
];
const SOCIAL = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
];

const ALERT_TYPES = [
  { key: "alert_enquiry", label: "Car enquiries", hint: "Questions about a car, including finance." },
  { key: "alert_reservation", label: "£99 reservations", hint: "Someone reserves a car online." },
  { key: "alert_valuation", label: "Valuations", hint: "Sell my car and part exchange requests." },
  { key: "alert_aftersale", label: "Aftersale", hint: "Warranty, servicing and MOT, help with a car." },
  { key: "alert_sourcing", label: "Car sourcing", hint: "Someone asks you to find a car for them." },
  { key: "alert_autocare", label: "Autocare bookings", hint: "Someone asks to book their car in.", ace: true },
];

const ALL_CARE = AUTOCARE.flatMap((g) => g.services.map(([id]) => id));

const CSS = `
  .web-care { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px 22px; }
  .web-care fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  .web-care legend { padding: 0; margin-bottom: 4px; font-weight: 600; font-size: 14px; }
  .web-care label { display: flex; align-items: center; gap: 10px; min-height: 40px; font-size: 14px; cursor: pointer; }
  .web-care input { width: 18px; height: 18px; flex: none; accent-color: #0E7490; margin: 0; }
  .web-switches { display: grid; gap: 6px; }
  .web-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px;
    border-radius: 10px; background: var(--panel-2, #f6f6f6); }
  .web-switch strong { display: block; font-size: 14px; }
  .web-switch span.small { display: block; }
  .web-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(360px, 0.9fr); gap: 20px; align-items: start; }
  @media (max-width: 1180px) { .web-layout { grid-template-columns: minmax(0, 1fr); } }
  .web-side { position: sticky; top: 16px; }
  @media (max-width: 1180px) { .web-side { position: static; } }
  .web-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  @media (max-width: 760px) { .web-grid { grid-template-columns: minmax(0, 1fr); } }
  .web-span { grid-column: 1 / -1; }

  .web-frame { border-radius: 12px; overflow: hidden; background: #0b0b0c; border: 1px solid var(--line, #e5e5e5); }
  .web-frame-bar { display: flex; align-items: center; gap: 6px; padding: 8px 12px; background: #17181c; color: #9aa3ab; font-size: 12px; }
  .web-frame-bar i { width: 9px; height: 9px; border-radius: 50%; background: #3a3d44; display: inline-block; }
  .web-frame-bar span { margin-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .web-frame-box { position: relative; height: 620px; overflow: hidden; background: #fff; display: flex; justify-content: center; }
  .web-frame-box iframe { border: 0; background: #fff; flex: none; }
  .web-frame-box.desktop { display: block; }
  .web-frame-box.desktop iframe { position: absolute; top: 0; left: 0; transform-origin: top left; }
  .web-frame-box.phone { background: #e9ecef; padding: 14px 0; }
  .web-frame-box.phone iframe { width: 375px; height: 100%; border-radius: 18px; box-shadow: 0 10px 30px rgba(0,0,0,.18); transform: none; }

  .web-hours { display: grid; gap: 6px; }
  .web-day { display: grid; grid-template-columns: 110px 110px minmax(0, 1fr); align-items: center; gap: 10px;
    padding: 8px 10px; border-radius: 10px; background: var(--panel-2, #f6f6f6); }
  .web-day.closed { opacity: .75; }
  .web-day-name { font-weight: 600; }
  .web-day-times { display: flex; align-items: center; gap: 8px; }
  .web-day-times .input { width: 100px; }
  .web-day-closed { color: var(--muted); font-size: 13px; }
  @media (max-width: 560px) { .web-day { grid-template-columns: 1fr auto; } .web-day-times { grid-column: 1 / -1; } }
  .web-summary { display: flex; flex-wrap: wrap; gap: 6px; }
  .web-chip { padding: 4px 10px; border-radius: 999px; background: #121317; color: #fff; font-size: 12.5px; font-weight: 600; }

  .web-closed-list { display: grid; gap: 6px; }
  .web-closed-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--panel-2, #f6f6f6); }
  .web-closed-row strong { min-width: 120px; }
  .web-closed-row span { flex: 1; color: var(--muted); }
  .web-closed-add { display: grid; grid-template-columns: 170px minmax(0, 1fr) auto; gap: 8px; align-items: end; }
  @media (max-width: 560px) { .web-closed-add { grid-template-columns: 1fr; } }

  .web-review { display: grid; gap: 10px; padding: 12px; border-radius: 10px; background: var(--panel-2, #f6f6f6); }
  .web-review-top { display: flex; align-items: center; justify-content: space-between; }
  .web-review-who { display: grid; grid-template-columns: minmax(0, 1fr) 130px; gap: 10px; }
  .web-icon-btn:disabled { opacity: .35; cursor: default; }
  @media (max-width: 860px) { .web-review .web-icon-btn { min-width: 40px; min-height: 40px; } }

  .web-swatches { display: flex; gap: 8px; }
  .web-swatch { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; border: 2px solid transparent;
    background: var(--panel-2, #f6f6f6); cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; }
  .web-swatch i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); }
  .web-swatch.on { border-color: var(--ink); }
  .web-preview { padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; text-align: center; }
  .web-reset { background: none; border: 0; padding: 0; color: var(--muted); font: inherit; font-size: 12.5px; text-decoration: underline; cursor: pointer; }
  @media (max-width: 860px) { .web-reset { min-height: 40px; } }
  .web-reset:hover { color: var(--ink); }
  .web-icon-btn { background: none; border: 0; padding: 6px; border-radius: 8px; color: var(--muted); cursor: pointer; display: inline-grid; place-items: center; }
  .web-icon-btn:hover { background: #eaeaea; color: #c0392b; }

  .web-savebar { position: sticky; bottom: 12px; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 12px 16px; border-radius: 14px; background: #121317; color: #fff; box-shadow: 0 12px 30px rgba(0,0,0,.22); }
  .web-savebar .muted { color: #9aa3ab; }
  :root .web-savebar .btn-secondary { background: transparent; border-color: rgba(255, 255, 255, .45); color: #fff; }
  @media (max-width: 860px) { .web-savebar { flex-wrap: wrap; } .web-savebar .row { flex: 1 1 100%; flex-wrap: nowrap; } .web-savebar .btn { flex: 1; padding: 0 8px; } }
  .web-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #2CD4E6; margin-right: 8px; }
`;

const parse = (s, fallback) => {
  try { return JSON.parse(s); } catch { return fallback; }
};

// Days with the same hours side by side become one line, the same way the website shows them.
function summary(week) {
  const label = (d) => (week[d] ? `${week[d][0]}–${week[d][1]}` : "Closed");
  const keys = DAYS.map(([k]) => k);
  const out = [];
  for (let i = 0; i < keys.length;) {
    let j = i;
    while (j + 1 < keys.length && label(keys[j + 1]) === label(keys[i])) j++;
    out.push(`${i === j ? SHORT[keys[i]] : `${SHORT[keys[i]]}–${SHORT[keys[j]]}`} ${label(keys[i])}`);
    i = j + 1;
  }
  return out;
}

const niceDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB",
  { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const todayIso = () => new Date().toISOString().slice(0, 10);

function ResetLink({ field, form, defaults, set }) {
  if (form[field] === defaults[field]) return null;
  return (
    <button type="button" className="web-reset" onClick={() => set(field, defaults[field])}>
      <Undo2 size={12} style={{ verticalAlign: "-1px" }} /> Reset to default
    </button>
  );
}

function Preview({ version, draft }) {
  const frameRef = useRef(null);
  // Send the unsaved settings to the website in the frame, so every change shows as you make it.
  // The website asks for them when it loads ("ace-preview-ready") and gets them again on each change.
  const send = () => {
    const w = frameRef.current?.contentWindow;
    if (w) w.postMessage({ type: "ace-preview", settings: draft }, window.location.origin);
  };
  useEffect(send, [JSON.stringify(draft)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = (e) => {
      if (e.origin === window.location.origin && e.source === frameRef.current?.contentWindow
        && e.data?.type === "ace-preview-ready") send();
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  });
  const [view, setView] = useState("desktop");
  const site = useApp().site || {};
  const base = site.website_preview || "/prestige"; // the website at an address on this domain, so it can be framed
  const own = site.look === "skh"; // SKH's home page is the group's, not part of the car site
  const [path, setPath] = useState(own ? `${base}/stock` : base);
  const boxRef = useRef(null);
  const [scale, setScale] = useState(0.5);
  // desktop view: the site at 1280px wide, scaled down to fit the panel
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const fit = () => setScale(Math.min(1, el.clientWidth / 1280));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const src = `${path}${path.includes("?") ? "&" : "?"}preview=${version}`;
  return (
    <Card title="Website preview" icon={Monitor}
      actions={
        <div className="row" style={{ gap: 8 }}>
          <Segmented ariaLabel="Preview size" value={view} onChange={setView}
            options={[{ value: "desktop", label: "Desktop", icon: Monitor }, { value: "phone", label: "Phone", icon: Smartphone }]} />
          <a className="btn" href={path} target="_blank" rel="noopener noreferrer" title="Open in a new tab">
            <ExternalLink size={15} /><span>Open</span>
          </a>
        </div>
      }>
      <div className="stack-sm">
        <Select data-filter value={path} onChange={setPath} aria-label="Page to preview" options={[
          ...(own ? [] : [{ value: base, label: "Home" }]),
          { value: `${base}/stock`, label: "Stock" },
          { value: `${base}/valuation`, label: "Valuation" },
          { value: `${base}/after-sale`, label: "After sale" },
          ...(site.business === "ace" ? [{ value: `${base}/autocare`, label: "Autocare" }, { value: `${base}/autocare/services`, label: "Autocare services" }] : []),
        ]} />
        <div className="web-frame">
          <div className="web-frame-bar"><i /><i /><i /><span>{window.location.host.replace(/^www\./, "")}{path}</span></div>
          <div ref={boxRef} className={`web-frame-box ${view}`}>
            {view === "desktop" ? (
              <iframe ref={frameRef} key={src} title="Website preview" src={src}
                style={{ width: 1280, height: 620 / scale, transform: `scale(${scale})` }} />
            ) : (
              <iframe ref={frameRef} key={src} title="Website preview (phone)" src={src} />
            )}
          </div>
        </div>
        <span className="small muted"><RotateCw size={12} style={{ verticalAlign: "-1px" }} /> Changes show here as you make them. Customers see them once you save.</span>
      </div>
    </Card>
  );
}

export default function WebsitePage() {
  const { website_home: home = "/prestige", reply_name: name = "ACE Prestige Motors", business } = useApp().site || {};
  const ace = business === "ace"; // ACE: social links sit inside Contact details
  const load = useLoad(() => api.get("/admin/api/dealer/website/settings"), [], { quiet: false });
  const [form, setForm] = useState(null);
  const [announcementOn, setAnnouncementOn] = useState(false);
  const [newClosed, setNewClosed] = useState({ date: "", note: "" });
  const [version, setVersion] = useState(0);
  const [act, busy] = useAction();
  const d = load.data;

  useEffect(() => {
    if (!d) return;
    setForm({ ...d.settings });
    setAnnouncementOn(!!d.settings.announcement);
  }, [d]);

  // "Change services" on the Autocare page opens this one at its Autocare box.
  const loaded = !!form;
  useEffect(() => {
    if (loaded && window.location.hash === "#autocare") document.getElementById("autocare")?.closest(".card")?.scrollIntoView({ block: "start" });
  }, [loaded]);

  const week = useMemo(() => (form ? parse(form.hours, {}) : {}), [form]);
  const closed = useMemo(() => (form ? parse(form.closed_dates, []) : []), [form]);

  if (load.error) return <Alert tone="error" title="Couldn't load the website settings">{load.error.message}</Alert>;
  if (!d || !form) return <p className="muted">Loading…</p>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const defaults = d.defaults;
  const notOffered = (form.autocare_hidden || "").split(",").filter(Boolean);
  const setWeek = (next) => set("hours", JSON.stringify(next));
  const setDay = (day, value) => setWeek({ ...week, [day]: value });
  const copyMonday = () => setWeek(Object.fromEntries(DAYS.map(([k]) => [k, ["sat", "sun"].includes(k) ? week[k] : week.mon])));
  const setClosed = (list) => set("closed_dates", JSON.stringify(list));
  const addClosed = () => {
    if (!newClosed.date) return;
    const list = [...closed.filter((c) => c.date !== newClosed.date), { date: newClosed.date, note: newClosed.note.trim() }]
      .sort((a, b) => a.date.localeCompare(b.date));
    setClosed(list);
    setNewClosed({ date: "", note: "" });
  };

  const reviews = parse(form.reviews, []);
  const setReviews = (list) => set("reviews", JSON.stringify(list));
  const setReview = (i, part) => setReviews(reviews.map((r, n) => (n === i ? { ...r, ...part } : r)));
  const moveReview = (i, by) => {
    const list = [...reviews];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    setReviews(list);
  };

  const payloadOf = (f, on) => ({ ...f, announcement: on ? f.announcement : "" });
  const dirty = JSON.stringify(payloadOf(form, announcementOn)) !== JSON.stringify(d.settings);
  const style = STYLES.find((s) => s.value === form.announcement_style) || STYLES[0];
  const announcementText = form.announcement.trim();
  const pastClosed = closed.filter((c) => c.date < todayIso());

  const save = async () => {
    const res = await act(() => api.put("/admin/api/dealer/website/settings", payloadOf(form, announcementOn)));
    if (res) {
      setForm({ ...res.settings });
      setAnnouncementOn(!!res.settings.announcement);
      load.reload();
      setVersion((v) => v + 1);
    }
  };

  const social = SOCIAL.map((f) => (
    <Field key={f.key} label={f.label} hint="A full link starting https://. Blank hides the icon.">
      <Input value={form[f.key]} placeholder="https://" onChange={(e) => set(f.key, e.target.value)} disabled={!d.ready} />
      <ResetLink field={f.key} form={form} defaults={defaults} set={set} />
    </Field>
  ));

  return (
    <div className="stack">
      <style>{CSS}</style>
      <PageHeader title="Website"
        subtitle={`What the ${name} website shows. Change it here, save, and it's live.`}
        actions={
          <a className="btn btn-primary" href={home} target="_blank" rel="noopener noreferrer">
            <span>Open website</span><ExternalLink size={14} />
          </a>
        } />

      {!d.ready && (
        <Alert tone="warning" title="Settings not set up yet">
          The website's settings table isn't in this database yet, so changes can't be saved here.
          The website shows the standard details until it is.
        </Alert>
      )}

      <div className="web-layout">
        <div className="stack">
          <Card title="Opening hours" icon={Clock}
            actions={<button type="button" className="web-reset" onClick={copyMonday}>Copy Monday to Tue–Fri</button>}>
            <div className="stack">
              <div className="web-hours">
                {DAYS.map(([key, name]) => {
                  const h = week[key];
                  return (
                    <div key={key} className={`web-day ${h ? "" : "closed"}`}>
                      <span className="web-day-name">{name}</span>
                      <Toggle checked={!!h} label={h ? "Open" : "Closed"}
                        onChange={(on) => setDay(key, on ? (week.mon || ["08:00", "20:00"]) : null)} />
                      {h ? (
                        <div className="web-day-times">
                          <Select aria-label={`${name} opens`} value={h[0]} options={TIMES} onChange={(v) => setDay(key, [v, h[1]])} />
                          <span className="muted">to</span>
                          <Select aria-label={`${name} closes`} value={h[1]} options={TIMES} onChange={(v) => setDay(key, [h[0], v])} />
                        </div>
                      ) : <span className="web-day-closed">Closed all day</span>}
                    </div>
                  );
                })}
              </div>
              <div className="stack-sm">
                <span className="small muted">On the website</span>
                <div className="web-summary">{summary(week).map((l) => <span key={l} className="web-chip">{l}</span>)}</div>
              </div>
              <ResetLink field="hours" form={form} defaults={defaults} set={set} />
            </div>
          </Card>

          <Card title="Holiday closures" icon={CalendarX}>
            <div className="stack">
              <p className="small muted" style={{ margin: 0 }}>
                Days you're shut on top of your normal hours. The website says "Closed today" on the day and lists upcoming ones under Visit us.
              </p>
              {closed.length > 0 ? (
                <div className="web-closed-list">
                  {closed.map((c) => (
                    <div key={c.date} className="web-closed-row" style={c.date < todayIso() ? { opacity: 0.5 } : undefined}>
                      <strong>{niceDate(c.date)}</strong>
                      <span>{c.note || "Closed"}{c.date < todayIso() ? " (passed)" : ""}</span>
                      <button type="button" className="web-icon-btn" aria-label={`Remove ${niceDate(c.date)}`}
                        onClick={() => setClosed(closed.filter((x) => x.date !== c.date))}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              ) : <span className="small muted">No closures planned.</span>}
              {pastClosed.length > 0 && (
                <button type="button" className="web-reset" onClick={() => setClosed(closed.filter((c) => c.date >= todayIso()))}>
                  Remove {pastClosed.length} past date{pastClosed.length === 1 ? "" : "s"}
                </button>
              )}
              <div className="web-closed-add">
                <Field label="Date"><Input type="date" value={newClosed.date} min={todayIso()}
                  onChange={(e) => setNewClosed((n) => ({ ...n, date: e.target.value }))} /></Field>
                <Field label="Note (optional)"><Input value={newClosed.note} maxLength={60} placeholder="e.g. Christmas Day"
                  onChange={(e) => setNewClosed((n) => ({ ...n, note: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") addClosed(); }} /></Field>
                <Button icon={Plus} onClick={addClosed} disabled={!newClosed.date}>Add</Button>
              </div>
            </div>
          </Card>

          <Card title="Announcement bar" icon={Megaphone}>
            <div className="stack">
              <Toggle checked={announcementOn} onChange={setAnnouncementOn} label="Show an announcement across the top of the website" />
              {announcementOn && (
                <div className="web-grid">
                  <Field className="web-span" label="Announcement"
                    hint={`${form.announcement.length} of ${ANNOUNCEMENT_MAX} characters. One line of news or an offer.`}>
                    <Textarea rows={2} maxLength={ANNOUNCEMENT_MAX} value={form.announcement}
                      onChange={(e) => set("announcement", e.target.value)} />
                  </Field>
                  <Field className="web-span" label="Colour">
                    <div className="web-swatches" role="radiogroup" aria-label="Announcement colour">
                      {STYLES.map((s) => (
                        <button key={s.value} type="button" role="radio" aria-checked={form.announcement_style === s.value}
                          className={`web-swatch ${form.announcement_style === s.value ? "on" : ""}`}
                          onClick={() => set("announcement_style", s.value)}>
                          <i style={{ background: s.bg }} />{s.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                  <Field label="Show from (optional)" hint="Blank: straight away.">
                    <Input type="date" value={form.announcement_from} onChange={(e) => set("announcement_from", e.target.value)} />
                  </Field>
                  <Field label="Show until (optional)" hint="Last day it shows. Blank: until you turn it off.">
                    <Input type="date" value={form.announcement_until} min={form.announcement_from || undefined}
                      onChange={(e) => set("announcement_until", e.target.value)} />
                  </Field>
                  <Field className="web-span" label="Link (optional)" hint={`A page on the website, such as ${home === "/" ? "" : home}/stock, or a full https:// link.`}>
                    <Input value={form.announcement_link} onChange={(e) => set("announcement_link", e.target.value)} />
                  </Field>
                  {announcementText && (
                    <div className="web-span stack-sm">
                      <span className="small muted">Preview</span>
                      <div className="web-preview" style={{ background: style.bg, color: style.fg }}>
                        {announcementText}{form.announcement_link.trim() ? " ›" : ""}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          <Card title="Contact details" icon={Phone}>
            <div className="web-grid">
              {CONTACT.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  <Input value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} disabled={!d.ready} />
                  <ResetLink field={f.key} form={form} defaults={defaults} set={set} />
                </Field>
              ))}
              {ace && social}
            </div>
          </Card>

          {ace && (
            <Card title="Reviews" icon={Star}>
              <div className="stack">
                <p className="small muted" style={{ margin: 0 }}>
                  Customers slide through these on the home page. Only add real reviews, in the customer's own words, from people
                  happy to be shown. With none here, the website leaves the section out.
                </p>
                {reviews.map((r, i) => (
                  <div key={i} className="web-review" role="group" aria-label={`Review ${i + 1}`}>
                    <div className="web-review-top">
                      <strong>Review {i + 1}</strong>
                      <div className="row" style={{ gap: 2 }}>
                        <button type="button" className="web-icon-btn" aria-label={`Move review ${i + 1} up`} disabled={i === 0}
                          onClick={() => moveReview(i, -1)}><ChevronUp size={16} /></button>
                        <button type="button" className="web-icon-btn" aria-label={`Move review ${i + 1} down`} disabled={i === reviews.length - 1}
                          onClick={() => moveReview(i, 1)}><ChevronDown size={16} /></button>
                        <button type="button" className="web-icon-btn" aria-label={`Delete review ${i + 1}`}
                          onClick={() => setReviews(reviews.filter((_, n) => n !== i))}><Trash2 size={15} /></button>
                      </div>
                    </div>
                    <div className="web-review-who">
                      <Field label="Customer's name"><Input value={r.name} maxLength={60} placeholder="First name is enough"
                        onChange={(e) => setReview(i, { name: e.target.value })} /></Field>
                      <Field label="Stars"><Select value={r.stars} options={STARS} onChange={(v) => setReview(i, { stars: Number(v) })} /></Field>
                    </div>
                    <Field label="What they said" hint={`${r.text.length} of ${REVIEW_MAX} characters.`}>
                      <Textarea rows={3} maxLength={REVIEW_MAX} value={r.text} onChange={(e) => setReview(i, { text: e.target.value })} />
                    </Field>
                  </div>
                ))}
                <div>
                  <Button icon={Plus} disabled={!d.ready || reviews.length >= REVIEWS_MAX}
                    onClick={() => setReviews([...reviews, { name: "", stars: 5, text: "" }])}>Add a review</Button>
                </div>
              </div>
            </Card>
          )}

          {ace && (
            <Card title="Autocare" icon={Wrench}>
              <div className="stack" id="autocare">
                <div className="web-switch">
                  <div>
                    <strong>Show Autocare on the website</strong>
                    <span className="small muted">Off: customers can't see it. Pick Autocare in the website preview to look first.</span>
                  </div>
                  <Toggle checked={form.autocare === "on"} label={form.autocare === "on" ? "On" : "Off"}
                    onChange={(on) => set("autocare", on ? "on" : "off")} disabled={!d.ready} />
                </div>
                <div className="web-switch">
                  <div>
                    <strong>Find my car</strong>
                    <span className="small muted">Customers type their reg to see their car and what's worth checking. Each car costs about 6p + VAT the first time (21p if it has no MOT yet), at most 50 paid lookups a day. Off: they type the reg and book as normal.</span>
                  </div>
                  <Toggle checked={form.autocare_lookup !== "off"} label={form.autocare_lookup !== "off" ? "On" : "Off"}
                    onChange={(on) => set("autocare_lookup", on ? "on" : "off")} disabled={!d.ready} />
                </div>
                <span className="small muted">Tick the services you offer. The rest aren't listed and can't be booked.</span>
                <div className="web-care">
                  {AUTOCARE.map((g) => (
                    <fieldset key={g.name} disabled={!d.ready}>
                      <legend>{g.name}</legend>
                      {g.services.map(([id, name]) => (
                        <label key={id}>
                          <input type="checkbox" checked={!notOffered.includes(id)}
                            onChange={(e) => set("autocare_hidden", ALL_CARE.filter((x) => (x === id ? !e.target.checked : notOffered.includes(x))).join(","))} />
                          {name}
                        </label>
                      ))}
                    </fieldset>
                  ))}
                </div>
                {form.autocare === "on" && notOffered.length === ALL_CARE.length && (
                  <Alert tone="warning" title="No services ticked">Tick at least one, or customers who open Autocare will find nothing there.</Alert>
                )}
              </div>
            </Card>
          )}

          <Card title="Emails" icon={Mail}>
            <div className="stack">
              <Field label="Send alerts to"
                hint={`Every alert goes to this one address. Leave blank to use your contact email (${form.email || defaults.email}).`}>
                <Input type="email" value={form.alert_email} placeholder={form.email || defaults.email}
                  onChange={(e) => set("alert_email", e.target.value)} disabled={!d.ready} />
              </Field>
              <div className="stack-sm">
                <span className="small muted">Email me when someone sends</span>
                <div className="web-switches">
                  {ALERT_TYPES.filter((t) => ace || !t.ace).map((t) => (
                    <div key={t.key} className="web-switch">
                      <div><strong>{t.label}</strong><span className="small muted">{t.hint}</span></div>
                      <Toggle checked={form[t.key] !== "off"} label={form[t.key] !== "off" ? "On" : "Off"}
                        onChange={(on) => set(t.key, on ? "on" : "off")} disabled={!d.ready} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="web-switch">
                <div>
                  <strong>Confirmation emails to customers</strong>
                  <span className="small muted">"Thanks, we've got it" with what happens next, after every enquiry, reservation, valuation, aftersale and sourcing request{ace ? ", and every Autocare booking" : ""}. Their replies come to your contact email.</span>
                </div>
                <Toggle checked={form.customer_emails !== "off"} label={form.customer_emails !== "off" ? "On" : "Off"}
                  onChange={(on) => set("customer_emails", on ? "on" : "off")} disabled={!d.ready} />
              </div>
              <Alert tone="info" title="Before emails can go out">
                Emails are sent through Resend once its key is added on Railway. Until you verify your own domain in Resend,
                it only delivers to the email you signed up to Resend with: use that address above, and customer emails
                start working once the domain is verified.
              </Alert>
            </div>
          </Card>

          {!ace && (
            <Card title="Social links" icon={Share2}>
              <div className="web-grid">{social}</div>
            </Card>
          )}
        </div>

        <div className="web-side">
          <Preview version={version} draft={payloadOf(form, announcementOn)} />
        </div>
      </div>

      <div className="web-savebar">
        <span>{dirty ? <><span className="web-dot" />Unsaved changes</> : <span className="muted">Everything is saved and live.</span>}</span>
        <div className="row" style={{ gap: 8 }}>
          {dirty && <Button onClick={() => { setForm({ ...d.settings }); setAnnouncementOn(!!d.settings.announcement); }}>Undo changes</Button>}
          <Button variant="primary" icon={Save} busy={busy} disabled={!d.ready || !dirty} onClick={save}>Save and publish</Button>
        </div>
      </div>
    </div>
  );
}
