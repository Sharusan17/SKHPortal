"""Which business this copy of the admin belongs to, and the lock that keeps businesses apart.

One set of code runs every business; each has its own services and its own database:
  BUSINESS   "skh" (the default) or "ace"
  ACE_URL    on SKH only: ACE's own website address, once that site is live. From then on the SKH
             admin stops running the ACE website (no publishing, no Website page).

`claim` marks a database with its business the first time it is used. A copy set up as another
business then refuses to start on it, before it has changed anything. The website's API does the same
check on the same table (apps/api/src/claim.ts); keep the two in step.
"""
from __future__ import annotations

import os

BUSINESSES = {
    "skh": {"title": "SKH Admin", "name": "SKH Inc"},
    "ace": {"title": "ACE Admin", "name": "ACE Prestige Motors"},
}
WEBSITE_NAME = "ACE Prestige Motors"  # the car website, whichever business runs it
LOCK_KEY = 727274  # Postgres advisory lock, shared with the API, so two services starting together queue


def business() -> str:
    key = (os.environ.get("BUSINESS") or "").strip().lower() or "skh"
    if key not in BUSINESSES:
        raise RuntimeError(f"BUSINESS must be one of: {', '.join(BUSINESSES)}.")
    return key


def website_here() -> bool:
    """Whether this admin runs the car website (False on SKH once ACE has its own site)."""
    return business() == "ace" or not os.environ.get("ACE_URL", "").strip()


def website_path(path: str = "") -> str:
    """A page of the car website: /stock on ACE's own site, /prestige/stock on the SKH site."""
    return (path or "/") if business() == "ace" else f"/prestige{path}"


def info() -> dict:
    b = BUSINESSES[business()]
    here = website_here()
    return {"business": business(), "title": b["title"], "website": here, "website_home": website_path(),
            "reply_name": WEBSITE_NAME if here else b["name"]}


def claim(conn, schema: str) -> None:
    """Check this database is this business's, marking it if nobody has. Raises before any change."""
    want = business()
    with conn:
        conn.execute("SELECT pg_advisory_xact_lock(?)", (LOCK_KEY,))
        owner = None
        if conn.execute("SELECT to_regclass('business_lock.owner') AS t").fetchone()["t"]:
            row = conn.execute("SELECT business FROM business_lock.owner WHERE id = 1").fetchone()
            owner = row["business"] if row else None
        if owner == want:
            return
        if owner:
            raise RuntimeError(f"This database belongs to {owner.upper()}, but this service is set up as "
                               f"{want.upper()}. Nothing was changed. Check DATABASE_URL and BUSINESS.")
        # The first database was SKH's, from before marking: only SKH may take one that has data in it.
        if want != "skh" and conn.execute(
                "SELECT COALESCE(to_regclass(?), to_regclass('admin.business'), "
                "to_regclass('public.\"Vehicle\"')) AS t", (f'"{schema}".business',)).fetchone()["t"]:
            raise RuntimeError(f"This database already holds another business's data, so {want.upper()} can't use it. "
                               "Nothing was changed. Give it its own new database.")
        conn.executescript("CREATE SCHEMA IF NOT EXISTS business_lock; CREATE TABLE IF NOT EXISTS business_lock.owner "
                           "(id INTEGER PRIMARY KEY CHECK (id = 1), business TEXT NOT NULL)")
        conn.execute("INSERT INTO business_lock.owner (id, business) VALUES (1, ?)", (want,))
