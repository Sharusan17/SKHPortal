import { useState } from "react";
import { KeyRound, LogOut, Pencil, Plus, Save, ShieldCheck, UserRound, Users, X } from "lucide-react";
import {
  Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Textarea, Toggle, useAction, useLoad,
} from "../components/ui.jsx";
import { api, signOut } from "../api.js";
import { useApp } from "../context.js";
import PasswordDialog from "../components/PasswordDialog.jsx";

const BLANK = { first_name: "", last_name: "", email: "", role: "user", password: "" };

// /admin/users, from the people icon at the top. Everyone sees their own account (change password,
// sign out); admins also manage who can sign in, their role, and what users may do.
export default function UsersPage() {
  const { me, isAdmin, site } = useApp();
  if (site?.business === "ace") {
    return (
      <div className="stack">
        <PageHeader title={isAdmin ? "Users" : "Your account"}
          subtitle={isAdmin ? "Your account, who can sign in, and what they can do" : "Your sign-in"} />
        <div className={isAdmin ? "ace-users" : "ace-users is-one"}>
          {isAdmin && <PeopleAdmin ace />}
          <AccountCard me={me} ace />
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <PageHeader title={isAdmin ? "Users" : "Your account"}
        subtitle={isAdmin ? "Your account, who can sign in, and what they can do" : "Your sign-in"} />
      <AccountCard me={me} />
      {isAdmin && <PeopleAdmin />}
    </div>
  );
}

function AccountCard({ me, ace }) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  if (ace) {
    return (
      <Card title="Your account" className="ace-account">
        <div className="ace-me">
          <span className="ace-av" aria-hidden="true">{(me.name || "?").trim()[0]?.toUpperCase()}</span>
          <span className="list-text">
            <b>{me.name}</b>
            <span className="muted">{me.email}{me.owner ? " · owner" : ""}</span>
          </span>
          <Badge tone={me.role === "admin" ? "green" : "gray"}>{me.role === "admin" ? "Admin" : "User"}</Badge>
        </div>
        <Button icon={KeyRound} onClick={() => setPasswordOpen(true)}>Change password</Button>
        <Button icon={LogOut} onClick={signOut}>Sign out</Button>
        <Signature />
        {passwordOpen && <PasswordDialog me={me} onClose={() => setPasswordOpen(false)} />}
      </Card>
    );
  }
  return (
    <Card title="Your account" icon={UserRound}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div className="list-text">
          <span className="list-title">{me.name}</span>
          <span className="list-sub">{me.email}{me.owner ? " · owner" : ""}</span>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <Badge tone={me.role === "admin" ? "blue" : "gray"}>{me.role === "admin" ? "Admin" : "User"}</Badge>
          <Button icon={KeyRound} onClick={() => setPasswordOpen(true)}>Change password</Button>
          <Button icon={LogOut} onClick={signOut}>Sign out</Button>
        </div>
      </div>
      <Signature />
      {passwordOpen && <PasswordDialog me={me} onClose={() => setPasswordOpen(false)} />}
    </Card>
  );
}

// What goes under this person's emails to customers: made for them at ACE, written by them at SKH.
const Signature = () => (useApp().me.signature_made ? <SignaturePreview /> : <SignatureForm />);

// Also under the box an email is written in. Made by the server (api/email_signature.py), the same as it's sent.
// Its links don't open here: a stray tap would leave the page and lose the email being written.
export function SignaturePreview({ hint = "Goes under the emails you write to customers. The name is yours from this page; the email, phone numbers and opening hours are from the Website page." }) {
  const { me } = useApp();
  const load = useLoad(() => api.get("/admin/api/me/signature"), [me.signature]);
  return (
    <div className="account-signature">
      <p className="field-label">Your email signature</p>
      <p className="small muted">{hint}</p>
      {load.error ? <Alert tone="error">{load.error.message}</Alert>
        : <div className="signature-paper" inert="" dangerouslySetInnerHTML={{ __html: load.data?.html || "" }} />}
    </div>
  );
}

function SignatureForm() {
  const { me, site, refresh } = useApp();
  const [text, setText] = useState(me.signature || "");
  const [run, busy] = useAction();
  const save = async (e) => {
    e.preventDefault();
    const res = await run(() => api.post("/admin/api/me/signature", { signature: text }));
    if (res) { setText(res.signature); refresh(); }
  };
  return (
    <form className="stack account-signature" onSubmit={save}>
      <Field label="Your email signature" hint={`Goes under the emails you write to customers. Leave it empty to sign off as ${site?.reply_name || "the business"}.`}>
        <Textarea rows={4} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Your name\nYour role\nYour phone number"} />
      </Field>
      <div className="row row-end"><Button type="submit" variant="primary" icon={Save} busy={busy} disabled={text.trim() === (me.signature || "")}>Save signature</Button></div>
    </form>
  );
}

// Admins only: the people who can sign in, and the toggles for what users may do.
function PeopleAdmin({ ace }) {
  const { me } = useApp();
  const load = useLoad(() => api.get("/admin/api/users"), []);
  const [editing, setEditing] = useState(null); // null, "new", or a user id
  const [run, busy] = useAction();

  if (load.error) return <Alert tone="error">{load.error.message}</Alert>;
  if (!load.data) return <p className="muted">Loading…</p>;
  const { users, roles, permissions, permission_labels: labels, owner_email: ownerEmail, min_password: minPw,
    owner } = load.data;
  const roleOptions = Object.entries(roles).map(([value, label]) => ({ value, label }));

  const toggle = async (key, on) => {
    if (await run(() => api.put("/admin/api/settings/permissions", { [key]: on }))) load.reload();
  };
  const setActive = async (u, active) => {
    if (!active && !window.confirm(`Switch off ${u.name}? They won't be able to sign in until switched back on.`)) return;
    if (await run(() => api.patch(`/admin/api/users/${u.id}`, { active }))) load.reload();
  };

  if (ace) {
    const done = () => { setEditing(null); load.reload(); };
    const role = (r) => <Badge tone={r === "admin" ? "green" : "gray"}>{roles[r]}</Badge>;
    return (
      <div className="stack">
        {editing === "new" && <UserForm roles={roleOptions} minPw={minPw} onCancel={() => setEditing(null)} onSaved={done} />}
        <Card title="People" actions={editing !== "new" && <Button size="sm" variant="primary" icon={Plus} onClick={() => setEditing("new")}>Add user</Button>}>
          <table className="table ace-people">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th aria-label="Edit" /><th>Can sign in</th></tr></thead>
            <tbody>
              {editing === "owner" ? (
                <tr><td colSpan={5}>
                  <OwnerForm owner={owner} onCancel={() => setEditing(null)}
                    onSaved={() => { done(); window.dispatchEvent(new Event("approvals-changed")); }} />
                </td></tr>
              ) : (
                <tr>
                  <td>{owner?.name || "Owner"}{me.owner ? " (you)" : ""}</td>
                  <td>{ownerEmail}<span className="muted small">Owner, signs in with the password set on Railway</span></td>
                  <td>{role("admin")}</td>
                  <td><Button size="sm" icon={Pencil} onClick={() => setEditing("owner")}>Edit</Button></td>
                  <td className="muted">Always</td>
                </tr>
              )}
              {users.map((u) => (editing === u.id ? (
                <tr key={u.id}><td colSpan={5}>
                  <UserForm user={u} roles={roleOptions} minPw={minPw} self={u.email === me.email} onCancel={() => setEditing(null)} onSaved={done} />
                </td></tr>
              ) : (
                <tr key={u.id} className={u.active ? "" : "is-off"}>
                  <td>{u.name}{u.email === me.email ? " (you)" : ""}</td>
                  <td>{u.email}</td>
                  <td>{role(u.role)}</td>
                  <td><Button size="sm" icon={Pencil} onClick={() => setEditing(u.id)}>Edit</Button></td>
                  <td>{u.email !== me.email ? <Toggle checked={u.active} onChange={(on) => setActive(u, on)} label={u.active ? "On" : "Off"} />
                    : <span className="muted">On</span>}</td>
                </tr>
              )))}
            </tbody>
          </table>
          {users.length === 0 && <p className="small muted">No other users yet. Add one to give someone their own sign-in.</p>}
        </Card>
        <Card title="What users can do">
          <div className="stack">
            <p className="muted">
              Users can do everything on the Dealer side, and it saves straight away. That includes refunds,
              deleting cars, changing the website and paid lookups. On the Account side they see Home, Expenses,
              Flags and Reports (totals only), never the bank lines, the VAT return, investments or the business
              settings. Expenses and receipts they add wait for an admin on the Approvals page.
            </p>
            {Object.entries(labels).map(([key, label]) => (
              <Toggle key={key} checked={!!permissions[key]} disabled={busy} label={label} onChange={(on) => toggle(key, on)} />
            ))}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>Add user</Button>
      </div>

      {editing === "new" && (
        <UserForm roles={roleOptions} minPw={minPw} onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load.reload(); }} />
      )}

      <div className="grid-expenses">
        <Card title="People" icon={Users}>
          <div className="stack-sm">
            {editing === "owner" ? (
              <OwnerForm owner={owner} onCancel={() => setEditing(null)}
                onSaved={() => { setEditing(null); load.reload(); window.dispatchEvent(new Event("approvals-changed")); }} />
            ) : (
              <div className="list-row" style={{ alignItems: "center" }}>
                <span className="list-icon"><ShieldCheck size={16} /></span>
                <span className="list-text">
                  <span className="list-title">{owner?.name || "Owner"}{me.owner ? " (you)" : ""}</span>
                  <span className="list-sub">{ownerEmail} · owner · signs in with the password set on Railway</span>
                </span>
                <Badge tone="blue">Admin</Badge>
                <Button size="sm" icon={Pencil} onClick={() => setEditing("owner")}>Edit</Button>
              </div>
            )}
            {users.length === 0 && <p className="small muted">No other users yet. Add one to give someone their own sign-in.</p>}
            {users.map((u) => (editing === u.id ? (
              <UserForm key={u.id} user={u} roles={roleOptions} minPw={minPw} self={u.email === me.email}
                onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load.reload(); }} />
            ) : (
              <div key={u.id} className="list-row" style={{ alignItems: "center", opacity: u.active ? 1 : 0.55 }}>
                <span className="list-icon"><UserRound size={16} /></span>
                <span className="list-text">
                  <span className="list-title">{u.name}{u.email === me.email ? " (you)" : ""}</span>
                  <span className="list-sub">{u.email}{u.active ? "" : " · switched off"}</span>
                </span>
                <Badge tone={u.role === "admin" ? "blue" : "gray"}>{roles[u.role]}</Badge>
                <Button size="sm" icon={Pencil} onClick={() => setEditing(u.id)}>Edit</Button>
                {u.email !== me.email && (
                  <Toggle checked={u.active} onChange={(on) => setActive(u, on)} label={u.active ? "On" : "Off"} />
                )}
              </div>
            )))}
          </div>
        </Card>

        <Card title="What users can do" icon={KeyRound}>
          <div className="stack-sm">
            <p className="small muted">
              Users can do everything on the Dealer side, and it saves straight away. That includes refunds,
              deleting cars, changing the website and paid lookups. On the Account side they see Home, Expenses,
              Flags and Reports (totals only), never the bank lines, the VAT return, investments or the business
              settings. Expenses and receipts they add wait for an admin on the Approvals page.
            </p>
            {Object.entries(labels).map(([key, label]) => (
              <Toggle key={key} checked={!!permissions[key]} disabled={busy} label={label}
                onChange={(on) => toggle(key, on)} />
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function UserForm({ user, roles, minPw, self = false, onCancel, onSaved }) {
  const [run, busy] = useAction();
  const [f, setF] = useState(user ? { ...BLANK, ...user, password: "" } : BLANK);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  const save = async () => {
    const body = user
      ? { first_name: f.first_name, last_name: f.last_name, role: f.role, ...(f.password ? { password: f.password } : {}) }
      : f;
    const res = await run(() => (user ? api.patch(`/admin/api/users/${user.id}`, body) : api.post("/admin/api/users", body)));
    if (res) onSaved();
  };

  return (
    <Card title={user ? `Edit ${user.name}` : "Add a user"}>
      <div className="stack" style={{ whiteSpace: "normal" }}>
        <div className="grid-2">
          <Field label="First name"><Input value={f.first_name} onChange={set("first_name")} autoComplete="off" /></Field>
          <Field label="Last name"><Input value={f.last_name} onChange={set("last_name")} autoComplete="off" /></Field>
          <Field label="Email they sign in with" hint={user ? "The email can't be changed; add a new user instead." : undefined}>
            <Input type="email" value={f.email} disabled={!!user} onChange={set("email")} autoComplete="off" />
          </Field>
          <Field label="Role" hint={self ? "You can't take away your own admin access."
            : f.role === "marketer" ? "Sees only the names of unsold cars and their photos. Photo changes save straight away, without approval." : undefined}>
            <Select options={roles} value={f.role} disabled={self} onChange={set("role")} />
          </Field>
          <Field label={user ? "New password (leave blank to keep theirs)" : "First password"}
            hint={`At least ${minPw} characters. Tell them separately; they can change it after signing in.`}>
            <Input type="password" value={f.password} onChange={set("password")} autoComplete="new-password" />
          </Field>
        </div>
        <div className="row-end">
          <Button icon={X} onClick={onCancel}>Cancel</Button>
          <Button variant="primary" icon={Save} busy={busy} onClick={save}>{user ? "Save" : "Add user"}</Button>
        </div>
      </div>
    </Card>
  );
}

// The owner's name only: their email and password are set on Railway (ADMIN_EMAIL and
// ADMIN_PASSWORD_HASH), so they can't be changed here.
function OwnerForm({ owner, onCancel, onSaved }) {
  const [f, setF] = useState({ first_name: owner?.name === "Owner" ? "" : owner?.first_name || "",
    last_name: owner?.last_name || "" });
  const [run, busy] = useAction();
  const save = async () => {
    if (await run(() => api.put("/admin/api/owner", f))) onSaved();
  };
  return (
    <div className="user-form">
      <div className="grid-2">
        <Field label="First name"><Input value={f.first_name} autoFocus
          onChange={(e) => setF((s) => ({ ...s, first_name: e.target.value }))} /></Field>
        <Field label="Last name"><Input value={f.last_name}
          onChange={(e) => setF((s) => ({ ...s, last_name: e.target.value }))} /></Field>
      </div>
      <p className="small muted">
        Shown on this page, in the Home greeting and on comments. It's the same as Owner name in Business
        details. The owner's email and password are set on Railway.
      </p>
      <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
        <Button icon={X} onClick={onCancel}>Cancel</Button>
        <Button variant="primary" icon={Save} busy={busy} disabled={!f.first_name.trim()} onClick={save}>Save</Button>
      </div>
    </div>
  );
}
