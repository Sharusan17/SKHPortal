import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { brandOf } from "../brand.js";

// The admin sign-in, in the look of the business this address belongs to (`site`, from the server).
// The server sets a secure session cookie; nothing is kept in the browser here.
export default function LoginPage({ onSignedIn, notSetUp, site = {} }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const brand = brandOf(site.business);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/admin/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Couldn't sign in.");
      setPassword("");
      onSignedIn(data.business);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-screen" style={brand ? { "--photo": `url(${brand.photo})` } : undefined}>
      <form className="login-card" onSubmit={submit}>
        {brand
          ? <img className="login-logo" src={brand.logo} alt={brand.name} width={brand.width} height={brand.height} />
          : <span className="login-name">DealerPortal</span>}
        <h1>Sign in</h1>
        <p className="login-sub">Sign in to the accounts and VAT dashboard.</p>
        {notSetUp && (
          <div className="login-error">Sign-in isn't set up on the server yet. Add ADMIN_EMAIL, ADMIN_PASSWORD_HASH and SESSION_SECRET.</div>
        )}
        <label className="login-field">
          <span>Email</span>
          <input type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="login-field">
          <label htmlFor="login-password">Password</label>
          <div className="login-secret">
            <input id="login-password" type={shown ? "text" : "password"} autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"}>
              {shown ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {error && <div className="login-error" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary login-go" disabled={busy}>
          {busy && <Loader2 size={16} className="spin" />}Sign in
        </button>
      </form>
    </main>
  );
}
