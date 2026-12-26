import { useState } from "react";
import { Check, Download, FlaskConical, ShieldCheck } from "lucide-react";
import { download } from "../api.js";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea, Toggle } from "../components/ui.jsx";
import BusinessProfiles from "./dealer/BusinessProfiles.jsx";
import { LogoUpload, YearEndPicker } from "./BusinessPage.jsx";

// ACE's layout of the business details. BusinessForm in BusinessPage.jsx holds the values, the
// checks and the save; this only lays them out.
export default function AceBusinessForm({ form, set, setText, meta, business, check, hmrcHere, checking, onCheck, saving, onSave }) {
  const [found, setFound] = useState([]);
  const status = form.company_status.trim();
  const locked = !!business.numbers_locked;
  const text = (key, label, props) => <Field label={label}><Input value={form[key]} onChange={setText(key)} {...props} /></Field>;
  return (
    <div className="stack">
      <div className="ace-biz">
        <div className="stack">
          <Card title="Company">
            <div className="stack">
              <div className="grid-2">
                {text("company_number", "Company number", { maxLength: 10 })}
                {text("company_name", "Company name")}
                {text("trading_name", "Trading name (optional)")}
                {text("company_status", "Status")}
              </div>
              {status && status.toLowerCase() !== "active" && (
                <Alert tone="warning">Companies House lists this company as <strong>{status}</strong>, not active.</Alert>
              )}
              <Field label="Registered office address">
                <Textarea value={form.registered_office} onChange={setText("registered_office")} />
              </Field>
              <div>
                <Button size="sm" icon={ShieldCheck} busy={checking} onClick={async () => { setFound([]); setFound(await onCheck()); }}>
                  Check details with Companies House and HMRC
                </Button>
              </div>
              {found.length > 0 && (
                <div className="stack-sm" role="status">
                  {found.map((f) => <Alert key={f.title} tone={f.tone} title={f.title}>{f.text}</Alert>)}
                </div>
              )}
              {meta.lookups.hmrc && meta.lookups.hmrc_sandbox && (
                <div className="row small muted">
                  <Badge tone="orange" icon={FlaskConical}>HMRC test mode</Badge>
                  <span>HMRC only recognises its test numbers (such as 553557881) until production credentials are set up.</span>
                </div>
              )}
              <div className="grid-2">
                {text("incorporation_date", "Incorporated", { type: "date" })}
                {text("sic_codes", "SIC codes")}
              </div>
              <Field label="Active directors (one per line)">
                <Textarea value={form.directors} onChange={setText("directors")} />
              </Field>
            </div>
          </Card>

          <Card title="Contact and bank">
            <div className="stack">
              <p className="small muted">Printed on your sales invoices, with the company name, phone, email, VAT number, registered office and company number above.</p>
              <div className="grid-2">
                <Field label="Your name" hint="Home greets you with it"><Input value={form.owner_name} onChange={setText("owner_name")} placeholder="e.g. Sharusan" /></Field>
                {text("email", "Contact email", { type: "email" })}
                {text("phone", "Phone", { type: "tel" })}
                {text("sort_code", "Sort code", { placeholder: "e.g. 20-19-97" })}
                {text("account_no", "Account number", { inputMode: "numeric" })}
              </div>
              <div className="grid-2">
                <Field label="First invoice number" hint={locked ? `Locked once invoices exist. Next: ${business.next_invoice_no}`
                  : "Carry on from your last paper or Word invoice, so no number is used twice."}>
                  <Input type="number" min="1" max="9999" value={form.invoice_start ?? ""} disabled={locked} onChange={setText("invoice_start")} placeholder="1" />
                </Field>
                <Field label="First stock number" hint={locked ? `Locked once invoices exist. Next: ${business.next_stock_no}`
                  : "Changing it renumbers the cars already in the stock book, in the order they were added."}>
                  <Input type="number" min="1" max="9999" value={form.stock_start ?? ""} disabled={locked} onChange={setText("stock_start")} placeholder="1" />
                </Field>
              </div>
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card title="VAT">
            <div className="stack">
              <div className="grid-2">
                {text("vrn", "VAT registration number", { placeholder: "GB 123 4567 82" })}
                <Field label="VAT stagger">
                  <Select value={form.stagger} onChange={set("stagger")}
                    options={Object.entries(meta.staggers).map(([value, label]) => ({ value, label }))} />
                </Field>
              </div>
              {check && (check.checksum_ok ? (
                <div><Badge tone="green" icon={Check}>{check.formatted} passes the HMRC check-digit test</Badge></div>
              ) : !check.shape_ok ? (
                <Alert tone="error">A VAT number is 9 digits (or 12 with a branch code).</Alert>
              ) : !hmrcHere && !check.hmrc_confirmed && (
                <Alert tone="warning">
                  This VAT number fails the check-digit test. Check it against your VAT certificate
                  {meta.lookups.hmrc ? " or use the check button." : "."}
                </Alert>
              ))}
              <div className="grid-2">
                <Field label="Accounting scheme">
                  <Select value={form.accounting_scheme} onChange={set("accounting_scheme")} options={meta.accounting_schemes} />
                </Field>
                <Field label="Financial year end" hint="Your company's accounting year end; the Financial year period uses it."><YearEndPicker value={form.year_end} onChange={set("year_end")} /></Field>
                {text("vat_reg_date", "VAT effective registration date", { type: "date", min: "1973-04-01" })}
              </div>
              {form.accounting_scheme !== meta.accounting_schemes[0] && (
                <Alert tone="warning">
                  Margin-scheme car sales can&apos;t be accounted for under {form.accounting_scheme}. All
                  calculations here assume standard (invoice) accounting.
                </Alert>
              )}
              <Toggle checked={form.uses_margin_scheme} onChange={set("uses_margin_scheme")} label="Uses the margin scheme for second-hand cars" />
            </div>
          </Card>
          <Card title="Invoice logo"><LogoUpload hasLogo={business.has_logo} /></Card>
          <BusinessProfiles addOnTop />
          <Card title="Backup">
            <div className="stack">
              <p className="muted">All your data is in vat.db and the receipts folder on this computer. Keep a copy somewhere else, such as a USB stick. To restore, unzip it into the app folder.</p>
              <div><Button icon={Download} onClick={() => download("/admin/api/backup.zip")}>Download backup</Button></div>
            </div>
          </Card>
        </div>
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <Button variant="primary" icon={Check} onClick={onSave} busy={saving}>Save business details</Button>
      </div>
    </div>
  );
}
