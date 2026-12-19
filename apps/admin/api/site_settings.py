"""Website settings: the opening hours, contact details, social links and the announcement bar that
the Prestige Motors website shows.

The website keeps them in its own "SiteSetting" table in the shared database (key, value, updatedAt).
A setting with no row shows its default. Saving a value equal to its default deletes the row, so the
table only holds what has been changed.

Routes sit under /api/dealer/website/settings. Reading is open to users. Changing them is a change to
the website, so a user's save waits for an admin's approval (see users._USER_WRITES).
"""
from __future__ import annotations

import re

from fastapi import Depends, HTTPException

from listings import website_schema

DEFAULTS = {
    "hours_weekday": "Mon–Sat 08:00–20:00",
    "hours_sunday": "Sun 10:00–16:00",
    "phone": "07398 984736",
    "email": "aceprestigemotors@outlook.com",
    "whatsapp": "07398 984736",
    "instagram": "https://www.instagram.com/4c3prestigemotors",
    "facebook": "",
    "tiktok": "",
    "youtube": "",
    "announcement": "",
    "announcement_link": "",
}
LABELS = {
    "hours_weekday": "Weekday hours", "hours_sunday": "Sunday hours", "phone": "Phone", "email": "Email",
    "whatsapp": "WhatsApp", "instagram": "Instagram", "facebook": "Facebook", "tiktok": "TikTok",
    "youtube": "YouTube", "announcement": "Announcement", "announcement_link": "Announcement link",
}
LINKS = ("instagram", "facebook", "tiktok", "youtube")
REQUIRED = ("hours_weekday", "hours_sunday", "phone", "email")  # the website can't show these blank
MAX_LENGTH = 200
MAX_ANNOUNCEMENT = 160

_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_PHONE = re.compile(r"[0-9+ ]+")
_HTTPS = re.compile(r"https://\S{3,}")
_PATH = re.compile(r"/(?!/)\S*")  # a page on the website: starts with one slash


def _table() -> str:
    return f'"{website_schema()}"."SiteSetting"'


def ready(conn) -> bool:
    """Whether the website's settings table is in this database (it is once its migration has run)."""
    r = conn.execute("SELECT to_regclass(?) AS t", (f'"{website_schema()}"."SiteSetting"',)).fetchone()
    return bool(r and r["t"])


def clean(data: dict) -> dict:
    """Check the settings sent in. Returns only the keys sent, trimmed; raises ValueError with a
    message a person can act on."""
    if not isinstance(data, dict):
        raise ValueError("Send the settings as a list of name and value pairs.")
    out = {}
    for key, raw in data.items():
        if key not in DEFAULTS:
            raise ValueError(f"Unknown setting: {key}.")
        label = LABELS[key]
        if raw is None:
            raw = ""
        if not isinstance(raw, str):
            raise ValueError(f"{label} must be text.")
        v = raw.strip()
        limit = MAX_ANNOUNCEMENT if key == "announcement" else MAX_LENGTH
        if len(v) > limit:
            raise ValueError(f"{label} must be {limit} characters or fewer.")
        if not v and key in REQUIRED:
            raise ValueError(f"{label} can't be blank. Use Reset to default to go back to {DEFAULTS[key]}.")
        if v and key in ("phone", "whatsapp") and not _PHONE.fullmatch(v):
            raise ValueError(f"{label} can use only numbers, spaces and a + sign.")
        if v and key == "email" and not _EMAIL.fullmatch(v):
            raise ValueError("That email address doesn't look right.")
        if v and key in LINKS and not _HTTPS.fullmatch(v):
            raise ValueError(f"{label} must be a full link starting https://, or left blank.")
        if v and key == "announcement_link" and not (_PATH.fullmatch(v) or _HTTPS.fullmatch(v)):
            raise ValueError("The announcement link must be a page on the website (starting /) or a full https:// link.")
        out[key] = v
    return out


def current(conn) -> dict:
    """Every setting, its stored value if it has one, otherwise its default."""
    stored = {}
    if ready(conn):
        stored = {r["key"]: r["value"] for r in conn.execute(f"SELECT key, value FROM {_table()}").fetchall()}
    return {k: stored.get(k, d) for k, d in DEFAULTS.items()}


def save(conn, data: dict) -> dict:
    if not ready(conn):
        raise ValueError("The website's settings table isn't in this database yet, so they can't be saved here.")
    values = clean(data)
    with conn:
        for key, value in values.items():
            if value == DEFAULTS[key]:
                conn.execute(f"DELETE FROM {_table()} WHERE key = ?", (key,))
            else:
                conn.execute(f'INSERT INTO {_table()} (key, value, "updatedAt") VALUES (?, ?, now()) '
                             'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()',
                             (key, value))
    return current(conn)


def register(app, db) -> None:
    @app.get("/api/dealer/website/settings")
    def get_settings(conn=Depends(db)):
        return {"settings": current(conn), "defaults": DEFAULTS, "ready": ready(conn)}

    @app.put("/api/dealer/website/settings")
    def put_settings(body: dict, conn=Depends(db)):
        try:
            out = save(conn, body)
        except ValueError as e:
            raise HTTPException(400, str(e)) from None
        return {"settings": out, "defaults": DEFAULTS, "ready": True, "message": "Website settings saved."}
