import { useEffect, useState } from "react";
import { Building2, Eye, Pencil, Plus, Search, Star, Trash2, Upload, X } from "lucide-react";
import { api } from "../../api.js";
import { useApp } from "../../context.js";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea, Toggle, useAction, useLoad, useToast } from "../../components/ui.jsx";

// The businesses a Service/MOT invoice can come from: this one (details from the form above) and
// any other real business the owner runs, each with its own logo, style, colour and number prefix.

const BLANK = { name: "", company_no: "", vat_no: "", address: "", phone: "", email: "", website: "",
  sort_code: "", account_no: "", prefix: "", style: "workshop", colour: "#042433", confirm: false };
const COLOURS = ["#042433", "#1F4E79", "#0F766E", "#15803D", "#B3261E", "#C2410C", "#7C2D12", "#111827"];

// addOnTop: the Add button sits in the box's heading (ACE's Business page).
export default function BusinessProfiles({ addOnTop = false }) {
  const { version, meta } = useApp();
  const load = useLoad(() => api.get("/admin/api/business-profiles"), [version]);
  const [editing, setEditing] = useState(null); // { start, id } while adding or changing one
  const [run, busy] = useAction();
  const toast = useToast();
  const styles = load.data?.styles || {};
  const list = load.data?.profiles || [];

  const remove = async (p) => {
    if (!window.confirm(`Remove ${p.name}? This can't be undone.`)) return;
    if (await run(() => api.del(`/admin/api/business-profiles/${p.id}`), { quiet: true })) {
      toast("success", `${p.name} removed.`);
      load.reload();
    }
  };

  return (
    <Card title="Businesses and templates" icon={Building2} className="tone-sand"
      actions={addOnTop && !editing && <Button size="sm" icon={Plus} onClick={() => setEditing({ start: BLANK, id: null })}>Add another business</Button>}>
      <style>{BP_CSS}</style>
      <div className="stack">
        <p className="muted small">
          Who your Service and MOT invoices come from. Each business has its own logo, default
          template and numbering; you can pick another template on each invoice. Only add businesses you own or run.
          Invoices from another business are kept here as records only: they don't count in this
          business's bank or VAT return.
        </p>
        {load.error && <Alert tone="error">{load.error.message}</Alert>}
        <div className="bp-list">
          {list.map((p) => (
            <div key={p.id} className="bp-row">
              <span className="bp-swatch" style={{ background: p.colour }} aria-hidden="true" />
              <div className="bp-logo">
                {p.has_logo ? <img src={`/admin/api/business-profiles/${p.id}/logo?v=${version}`} alt="" /> : <Building2 size={18} />}
              </div>
              <div className="bp-text">
                <div className="bp-name">
                  {p.name} {p.is_main && <Badge tone="blue" icon={Star}>This business</Badge>}
                </div>
                <div className="small muted">
                  {p.prefix}-0001 · {styles[p.style] || p.style} style · {p.vat_registered ? `VAT ${p.vat_no_formatted}` : "Not VAT registered"}
                  {" · "}{p.invoices} invoice{p.invoices === 1 ? "" : "s"}
                </div>
              </div>
              <div className="bp-acts">
                <a className="btn btn-sm btn-ghost" href={`/admin/api/business-profiles/${p.id}/preview`} target="_blank" rel="noreferrer">
                  <Eye size={15} /> <span>Sample</span>
                </a>
                <Button size="sm" icon={Pencil} onClick={() => setEditing({ start: p, id: p.id })}>Change</Button>
                {!p.is_main && !p.invoices && (
                  <button type="button" className="icon-btn" aria-label={`Remove ${p.name}`} title="Remove"
                    disabled={busy} onClick={() => remove(p)}><Trash2 size={15} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
        {!addOnTop && !editing && (
          <div className="row">
            <Button icon={Plus} onClick={() => setEditing({ start: BLANK, id: null })}>Add another business</Button>
          </div>
        )}
        {editing && (
          <ProfileForm key={editing.id ?? "new"} start={editing.start} id={editing.id} styles={styles}
            hasCh={!!meta.lookups?.companies_house}
            onCancel={() => setEditing(null)} onDone={() => { setEditing(null); load.reload(); }} />
        )}
      </div>
    </Card>
  );
}

function ProfileForm({ start, id, styles, hasCh, onDone, onCancel }) {
  const isMain = !!start.is_main;
  const [f, setF] = useState(() => ({ ...BLANK, ...start, vat_no: start.vat_no_formatted || start.vat_no || "" }));
  const [run, busy] = useAction();
  const [look, looking] = useAction();
  const [vrn, setVrn] = useState(null);
  const [logoV, setLogoV] = useState(Date.now());
  const [hasLogo, setHasLogo] = useState(!!start.has_logo);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  useEffect(() => {
    if (isMain || !f.vat_no.trim()) { setVrn(null); return undefined; }
    const t = setTimeout(() => api.get("/admin/api/vrn-check", { vrn: f.vat_no }).then(setVrn).catch(() => setVrn(null)), 250);
    return () => clearTimeout(t);
  }, [f.vat_no, isMain]);

  const lookup = async () => {
    const r = await look(() => api.post("/admin/api/lookup/companies-house", { company_number: f.company_no }), { quiet: true });
    if (r) {
      setF((x) => ({ ...x, name: r.company_name || x.name, company_no: r.company_number || x.company_no,
        address: (r.registered_office || "").split(/,\s*/).filter(Boolean).join("\n") || x.address }));
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const body = isMain ? { style: f.style, colour: f.colour } : f;
    const res = await run(() => (id ? api.patch(`/admin/api/business-profiles/${id}`, body)
      : api.post("/admin/api/business-profiles", body)));
    if (res) onDone(res);
  };

  const uploadLogo = async (file) => {
    if (!file || !id) return;
    const fd = new FormData();
    fd.append("file", file);
    if (await run(() => api.post(`/admin/api/business-profiles/${id}/logo`, fd))) { setHasLogo(true); setLogoV(Date.now()); }
  };
  const dropLogo = async () => {
    if (await run(() => api.del(`/admin/api/business-profiles/${id}/logo`), { quiet: true })) setHasLogo(false);
  };

  const vrnBad = vrn && !(vrn.shape_ok && vrn.checksum_ok);

  return (
    <form className="bp-form" onSubmit={save} noValidate>
      <div className="bp-form-h">
        <b>{isMain ? `${start.name}: invoice style` : id ? `Change ${start.name}` : "Add another business"}</b>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close"><X size={16} /></button>
      </div>
      {isMain && <p className="small muted">This business's name, address, VAT and bank details come from the form above.</p>}

      {!isMain && (
        <>
          <div className="bp-grid">
            <Field label="Company number" hint={hasCh ? "Fill the name and address from Companies House" : "Optional"}>
              <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                <Input value={f.company_no} onChange={set("company_no")} />
                {hasCh && <Button type="button" size="sm" icon={Search} busy={looking} disabled={!f.company_no.trim()} onClick={lookup}>Look up</Button>}
              </div>
            </Field>
            <Field label="Business name"><Input value={f.name} onChange={set("name")} /></Field>
            <Field label="VAT number" hint="Leave blank if it isn't VAT registered (then it can't charge VAT)"
              error={vrnBad ? "That isn't a real UK VAT number." : undefined}>
              <Input value={f.vat_no} onChange={set("vat_no")} />
            </Field>
            <Field label="Address" hint="One line each, printed on the invoice">
              <Textarea rows={3} value={f.address} onChange={set("address")} />
            </Field>
            <Field label="Phone"><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
            <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
            <Field label="Website" hint="Optional"><Input value={f.website} onChange={set("website")} /></Field>
            <Field label="Sort code"><Input inputMode="numeric" value={f.sort_code} onChange={set("sort_code")} /></Field>
            <Field label="Account number"><Input inputMode="numeric" value={f.account_no} onChange={set("account_no")} /></Field>
            <Field label="Invoice prefix" hint={`Its invoices are ${(f.prefix || "XX").toUpperCase()}-0001, -0002…`}>
              <Input value={f.prefix} maxLength={4} disabled={!!start.invoices} onChange={set("prefix")}
                style={{ textTransform: "uppercase" }} />
            </Field>
          </div>
          <div className="bp-logo-edit">
            <div className="bp-logo bp-logo-lg">
              {hasLogo && id ? <img src={`/admin/api/business-profiles/${id}/logo?v=${logoV}`} alt="Logo" /> : <span className="small muted">No logo</span>}
            </div>
            {id ? (
              <div className="row" style={{ gap: 6 }}>
                <label className="btn btn-secondary btn-sm">
                  <Upload size={15} /><span>{hasLogo ? "Replace logo" : "Upload logo"}</span>
                  <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => uploadLogo(e.target.files[0])} />
                </label>
                {hasLogo && <Button size="sm" variant="ghost" type="button" onClick={dropLogo}>Remove logo</Button>}
              </div>
            ) : <span className="small muted">Add the logo once the business is saved.</span>}
          </div>
        </>
      )}

      <div className="bp-grid">
        <Field label="Invoice style">
          <Select value={f.style} onChange={set("style")} aria-label="Invoice style"
            options={Object.entries(styles).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="Brand colour">
          <div className="bp-colours">
            {COLOURS.map((c) => (
              <button key={c} type="button" className={`bp-colour${f.colour.toUpperCase() === c ? " on" : ""}`}
                style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => setF({ ...f, colour: c })} />
            ))}
            <input type="color" aria-label="Pick any colour" value={f.colour} onChange={(e) => setF({ ...f, colour: e.target.value.toUpperCase() })} />
          </div>
        </Field>
      </div>
      {id && (
        <p className="small">
          <a href={`/admin/api/business-profiles/${id}/preview?style=${f.style}`} target="_blank" rel="noreferrer">
            See a sample in the {styles[f.style] || f.style} style
          </a>{" "}<span className="muted">(save first to see a new colour)</span>
        </p>
      )}

      {!isMain && !id && (
        <Toggle checked={f.confirm} onChange={(v) => setF({ ...f, confirm: v })}
          label="I own or run this business and may issue invoices in its name." />
      )}

      <div className="row bp-end">
        <Button variant="ghost" type="button" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" type="submit" busy={busy} disabled={!isMain && !id && !f.confirm}>
          {id ? "Save" : "Add business"}
        </Button>
      </div>
    </form>
  );
}

const BP_CSS = `
  .bp-list { display: flex; flex-direction: column; gap: 8px; }
  .bp-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border);
    border-radius: 12px; background: var(--surface); }
  .bp-swatch { width: 6px; align-self: stretch; border-radius: 4px; flex: none; }
  .bp-logo { width: 64px; height: 36px; border-radius: 6px; background: #fff; border: 1px solid var(--border);
    display: grid; place-items: center; overflow: hidden; flex: none; color: var(--muted); }
  .bp-logo img { max-width: 100%; max-height: 100%; }
  .bp-logo-lg { width: 180px; height: 98px; padding: 6px; }
  .bp-text { flex: 1; min-width: 0; }
  .bp-name { font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .bp-acts { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .bp-form { display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 12px; background: var(--panel); }
  .bp-form-h { display: flex; justify-content: space-between; align-items: center; }
  .bp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .bp-logo-edit { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .bp-colours { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; min-height: 38px; }
  .bp-colour { width: 26px; height: 26px; border-radius: 99px; border: 2px solid transparent; cursor: pointer; padding: 0;
    box-shadow: inset 0 0 0 2px #fff; }
  .bp-colour.on { border-color: var(--ink); }
  .bp-colours input[type=color] { width: 34px; height: 28px; border: 0; padding: 0; background: none; cursor: pointer; }
  .bp-end { justify-content: flex-end; }
  @media (max-width: 640px) { .bp-row { flex-wrap: wrap; } .bp-acts { width: 100%; justify-content: flex-start; } }
`;
