import { useEffect, useState } from "react";
import { ExternalLink, Globe, Save, Undo2 } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Button, Card, Field, Input, PageHeader, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";

// Website page: what the ACE Prestige Motors website shows about the business. Opening hours, contact
// details, social links and the announcement bar. A change goes live on the website once saved.

const GROUPS = [
  {
    title: "Opening hours",
    fields: [
      { key: "hours_weekday", label: "Weekday hours" },
      { key: "hours_sunday", label: "Sunday hours" },
    ],
  },
  {
    title: "Contact",
    fields: [
      { key: "phone", label: "Phone", hint: "Numbers, spaces and a + sign only." },
      { key: "email", label: "Email" },
      { key: "whatsapp", label: "WhatsApp", hint: "The number customers message. Leave blank to show no WhatsApp link." },
    ],
  },
  {
    title: "Social links",
    fields: [
      { key: "instagram", label: "Instagram", hint: "A full link starting https://. Leave blank to show none." },
      { key: "facebook", label: "Facebook", hint: "A full link starting https://. Leave blank to show none." },
      { key: "tiktok", label: "TikTok", hint: "A full link starting https://. Leave blank to show none." },
      { key: "youtube", label: "YouTube", hint: "A full link starting https://. Leave blank to show none." },
    ],
  },
];

const ANNOUNCEMENT_MAX = 160;
const CSS = `
  .web-preview { display: flex; gap: 12px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 16px;
    border-radius: var(--radius-sm); background: var(--ink); color: #fff; font-size: 14px; text-align: center; }
  .web-preview-link { font-weight: 600; text-decoration: underline; }
  .web-reset { background: none; border: 0; padding: 0; color: var(--muted); font: inherit; font-size: 12.5px;
    text-decoration: underline; cursor: pointer; }
  .web-reset:hover { color: var(--ink); }
  .web-reset:focus-visible { outline: none; box-shadow: var(--focus-ring); border-radius: 4px; }
  .web-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  @media (max-width: 760px) { .web-grid { grid-template-columns: minmax(0, 1fr); } }
  .web-span { grid-column: 1 / -1; }
`;

// Shown as a link under a field once it differs from the default.
function ResetLink({ field, form, defaults, set }) {
  if (form[field] === defaults[field]) return null;
  return (
    <button type="button" className="web-reset" onClick={() => set(field, defaults[field])}>
      <Undo2 size={12} style={{ verticalAlign: "-1px" }} /> Reset to default
    </button>
  );
}

export default function WebsitePage() {
  const load = useLoad(() => api.get("/admin/api/dealer/website/settings"), []);
  const [form, setForm] = useState(null);
  const [announcementOn, setAnnouncementOn] = useState(false);
  const [act, busy] = useAction();
  const d = load.data;

  useEffect(() => {
    if (!d) return;
    setForm({ ...d.settings });
    setAnnouncementOn(!!d.settings.announcement);
  }, [d]);

  if (load.error) return <Alert tone="error" title="Couldn't load the website settings">{load.error.message}</Alert>;
  if (!d || !form) return <p className="muted">Loading…</p>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const defaults = d.defaults;
  const announcementText = form.announcement.trim();
  const showPreview = announcementOn && announcementText;

  const resetAnnouncement = () => { set("announcement", ""); setAnnouncementOn(false); };

  const save = async () => {
    const payload = { ...form, announcement: announcementOn ? form.announcement : "" };
    const res = await act(() => api.put("/admin/api/dealer/website/settings", payload));
    if (res) {
      setForm({ ...res.settings });
      setAnnouncementOn(!!res.settings.announcement);
      load.reload();
    }
  };

  return (
    <div className="stack">
      <style>{CSS}</style>
      <PageHeader title="Website"
        subtitle="What the ACE Prestige Motors website shows: hours, contact details, social links and the announcement bar."
        actions={
          <a className="btn btn-primary" href="/prestige" target="_blank" rel="noopener noreferrer">
            <Globe size={16} /><span>Open website</span><ExternalLink size={14} />
          </a>
        } />

      {!d.ready && (
        <Alert tone="warning" title="Settings not set up yet">
          The website's settings table isn't in this database yet, so changes can't be saved here.
          The website shows the standard details until it is.
        </Alert>
      )}

      <Card title="Announcement bar" icon={Globe}>
        <div className="stack">
          <Toggle checked={announcementOn} onChange={setAnnouncementOn}
            label="Show an announcement across the top of the website" />
          {announcementOn && (
            <div className="web-grid">
              <Field className="web-span" label="Announcement" hint={`${form.announcement.length} of ${ANNOUNCEMENT_MAX} characters. Keep it short: one line of news or an offer.`}>
                <Textarea rows={2} maxLength={ANNOUNCEMENT_MAX} value={form.announcement}
                  onChange={(e) => set("announcement", e.target.value)} />
              </Field>
              <Field label="Link (optional)" hint="A page on the website, such as /prestige/stock, or a full https:// link.">
                <Input value={form.announcement_link} onChange={(e) => set("announcement_link", e.target.value)} />
                <ResetLink field="announcement_link" form={form} defaults={defaults} set={set} />
              </Field>
            </div>
          )}
          {showPreview && (
            <div className="stack-sm">
              <span className="small muted">Preview</span>
              <div className="web-preview" role="status">
                <span>{announcementText}</span>
                {form.announcement_link.trim() && <span className="web-preview-link">Find out more</span>}
              </div>
            </div>
          )}
          {!announcementOn && form.announcement !== defaults.announcement && (
            <div className="row">
              <button type="button" className="web-reset" onClick={resetAnnouncement}>
                <Undo2 size={12} style={{ verticalAlign: "-1px" }} /> Reset to default (no announcement)
              </button>
            </div>
          )}
        </div>
      </Card>

      {GROUPS.map((g) => (
        <Card key={g.title} title={g.title}>
          <div className="web-grid">
            {g.fields.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <Input value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} disabled={!d.ready} />
                <ResetLink field={f.key} form={form} defaults={defaults} set={set} />
              </Field>
            ))}
          </div>
        </Card>
      ))}

      <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
        <span className="small muted">Changes go live on the website once saved.</span>
        <Button variant="primary" icon={Save} busy={busy} disabled={!d.ready} onClick={save}>Save website settings</Button>
      </div>
    </div>
  );
}
