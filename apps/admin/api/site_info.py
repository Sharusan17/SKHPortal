"""The businesses this admin serves, and which part of the database belongs to each.

One set of services and one database run every business. Each business has its own sections (Postgres
schemas), so its cars, invoices, customers and logins never sit in the same tables as another's:

  portal.businesses   the list: id, key, name, admin_schema (this admin's tables), site_schema (its website's)

SKH was here first, so it keeps the sections it always had (admin, public). The website's API reads the
same list (apps/api/src/businesses.ts); keep the two in step.

Which business a request is for comes from who is signed in (server.build_app). A database connection
belongs to one business for life (conn.biz), so code that has a connection can only reach that
business's data.

  ACE_URL   ACE's own website address, once its domain is connected. Until then ACE's pages are shown
            at /prestige on the SKH site, run from the SKH admin, as before.
  SKH_URL   optional: SKH's address, for the "sign in at" message (skhinc.co.uk when it isn't set).
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, replace

PORTAL = "DealerPortal"  # shown before anyone has signed in
LOCK_KEY = 727274  # Postgres advisory lock, shared with the API, so two services starting together queue


@dataclass(frozen=True)
class Business:
    id: int
    key: str
    name: str
    admin_schema: str
    site_schema: str

    @property
    def title(self) -> str:
        return f"{self.key.upper()} Admin"


SKH = Business(1, "skh", "SKH Inc", "admin", "public")
ACE = Business(2, "ace", "ACE Prestige Motors", "ace_admin", "ace_site")
SEED = (SKH, ACE)

# Which look and wording the business's car website has.
PRESTIGE = "prestige"  # ACE's pages inside the SKH site, from before ACE had its own


def ace_url() -> str:
    return os.environ.get("ACE_URL", "").strip().rstrip("/")


def _bare(host: str) -> str:
    return host.strip().lower().split(":")[0].removeprefix("www.")


def only_business(host: str) -> str | None:
    """The one business whose login works at this web address: ACE on ACE's own domain, with or without
    the www, and SKH everywhere else, the same split as the website's. None when ACE has no domain yet,
    or the request didn't come through the website: then the login decides."""
    ace = ace_url().split("//")[-1]
    if not ace or not host.strip():
        return None
    return ACE.key if _bare(host) == _bare(ace) else SKH.key


def admin_address(biz: Business) -> str:
    """Where this business signs in, as shown to people."""
    url = ace_url() if biz.key == ACE.key else os.environ.get("SKH_URL", "").strip() or "https://www.skhinc.co.uk"
    return f"{_bare(url.split('//')[-1].split('/')[0])}/admin"


def look(biz: Business) -> str:
    """The website this admin's cars go on: "ace", "skh", or "prestige" (see ACE_URL above)."""
    return PRESTIGE if biz.key == "skh" and not ace_url() else biz.key


def website_path(biz: Business, path: str = "") -> str:
    """A page of the business's car website, as a link from the admin (which any domain can open)."""
    kind = look(biz)
    if kind == PRESTIGE:
        return f"/prestige{path}"
    if kind == "ace":
        return f"{ace_url() or '/ace-preview'}{path}" or "/"
    return path or "/"  # SKH's admin only opens on its own domain


def preview_path(biz: Business) -> str:
    """The same website at an address on this domain, for the preview on the Website page."""
    kind = look(biz)
    return "/prestige" if kind == PRESTIGE else f"/{kind}-preview"


def info(biz: Business) -> dict:
    return {"business": biz.key, "title": biz.title, "look": look(biz), "website_home": website_path(biz),
            "website_preview": preview_path(biz), "reply_name": website_name(biz)}


def website_name(biz: Business) -> str:
    """Whose name goes on replies to website customers."""
    return ACE.name if look(biz) == PRESTIGE else biz.name


def _plain(schema: str) -> str:
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", schema or ""):
        raise RuntimeError("Business sections must be plain schema names.")
    return schema


def register(conn) -> list[Business]:
    """Check this is the shared database, make the list of businesses if it isn't there, and return it.
    Raises before any change if the database was set up for ACE alone (the old separate copy)."""
    with conn:
        conn.execute("SELECT pg_advisory_xact_lock(?)", (LOCK_KEY,))
        if conn.execute("SELECT to_regclass('business_lock.owner') AS t").fetchone()["t"]:
            row = conn.execute("SELECT business FROM business_lock.owner WHERE id = 1").fetchone()
            if row and row["business"] != SKH.key:
                raise RuntimeError(f"This database was set up for {row['business'].upper()} alone. Nothing was changed. "
                                   "Point DATABASE_URL at the main database.")
        conn.executescript(
            "CREATE SCHEMA IF NOT EXISTS portal; CREATE TABLE IF NOT EXISTS portal.businesses ("
            "id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, "
            "admin_schema TEXT NOT NULL UNIQUE, site_schema TEXT NOT NULL UNIQUE)")
        for b in SEED:
            if b is SKH:  # in case its sections were given other names on Railway
                b = replace(b, admin_schema=_plain(os.environ.get("ADMIN_DB_SCHEMA") or b.admin_schema),
                            site_schema=_plain(os.environ.get("WEBSITE_SCHEMA") or b.site_schema))
            conn.execute("INSERT INTO portal.businesses (id, key, name, admin_schema, site_schema) "
                         "VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                         (b.id, b.key, b.name, b.admin_schema, b.site_schema))
    return [Business(r["id"], r["key"], r["name"], _plain(r["admin_schema"]), _plain(r["site_schema"]))
            for r in conn.execute("SELECT * FROM portal.businesses ORDER BY id").fetchall()]
