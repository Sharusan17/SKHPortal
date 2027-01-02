"""Website settings: the opening hours, contact details, social links and the announcement bar that
the Prestige Motors website shows.

The website keeps them in its own "SiteSetting" table in the shared database (key, value, updatedAt).
A setting with no row shows its default. Saving a value equal to its default deletes the row, so the
table only holds what has been changed.

Routes sit under /api/dealer/website/settings. Open to users, unless an
admin has switched the Dealer area off for them (see users._USER_WRITES).
"""
from __future__ import annotations

import json
import re
from datetime import date

from fastapi import Depends, HTTPException

import site_info as site
from listings import website_schema

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
# Opening hours: each day [open, close] as "HH:MM", or null when closed. Stored as JSON text.
DEFAULT_HOURS = {d: ["08:00", "20:00"] for d in DAYS[:6]} | {"sun": ["10:00", "16:00"]}
ANNOUNCEMENT_STYLES = ("dark", "cyan", "red")
MAX_CLOSED_DATES = 40
MAX_REVIEWS = 30
MAX_REVIEW_TEXT = 600

DEFAULTS = {
    "hours": json.dumps(DEFAULT_HOURS, separators=(",", ":")),
    "closed_dates": "[]",  # JSON list of {"date": "YYYY-MM-DD", "note": "Christmas Day"}
    "phone": "07398 984736",
    "email": "aceprestigemotors@outlook.com",
    "whatsapp": "07398 984736",
    "instagram": "https://www.instagram.com/4c3prestigemotors",
    "facebook": "",
    "tiktok": "",
    "youtube": "",
    "announcement": "",
    "announcement_link": "",
    "announcement_style": "dark",
    "announcement_from": "",  # YYYY-MM-DD, or "" for straight away
    "announcement_until": "",  # YYYY-MM-DD (last day shown), or "" for no end
    # Emails (sent by the website's API through Resend; never shown on the public website)
    "alert_email": "",  # where alerts go; "" = the contact email above
    "alert_enquiry": "on",
    "alert_reservation": "on",
    "alert_valuation": "on",
    "alert_aftersale": "on",
    "alert_sourcing": "on",
    "alert_autocare": "on",
    "customer_emails": "on",
    # ACE Autocare: whether its pages show, and the services ACE doesn't do (their ids, with commas between)
    "autocare": "off",
    "autocare_hidden": "",
    "autocare_lookup": "on",  # "Find my car" on its booking form: each new car costs a few pence
    # Customer reviews on ACE's home page: JSON list of {"name": "Jo", "stars": 5, "text": "..."}, in the order shown
    "reviews": "[]",
}
# SKH's own car site starts from the details on SKH's home page. Anything it hasn't got yet is blank,
# and the website leaves blank ones out.
_SKH_HOURS = {d: ["08:00", "18:00"] for d in DAYS[:6]} | {"sun": ["10:00", "16:00"]}
SKH_DEFAULTS = {**DEFAULTS, "hours": json.dumps(_SKH_HOURS, separators=(",", ":")), "email": "info@skhinc.co.uk",
                "whatsapp": "", "instagram": ""}


def defaults(conn) -> dict:
    return SKH_DEFAULTS if site.look(conn.biz) == "skh" else DEFAULTS


def _prefix(conn) -> str:
    """SKH's section already holds the details ACE's pages at /prestige use. SKH's own site keeps its
    details beside them under "skh." names, so neither shows the other's (the API does the same)."""
    return "skh." if site.look(conn.biz) == "skh" else ""


LABELS = {
    "hours": "Opening hours", "closed_dates": "Closed dates", "phone": "Phone", "email": "Email",
    "whatsapp": "WhatsApp", "instagram": "Instagram", "facebook": "Facebook", "tiktok": "TikTok",
    "youtube": "YouTube", "announcement": "Announcement", "announcement_link": "Announcement link",
    "announcement_style": "Announcement colour", "announcement_from": "Announcement start",
    "announcement_until": "Announcement end",
    "alert_email": "Send alerts to", "alert_enquiry": "Enquiry alerts", "alert_reservation": "Reservation alerts",
    "alert_valuation": "Valuation alerts", "alert_aftersale": "Aftersale alerts", "alert_sourcing": "Sourcing alerts", "customer_emails": "Customer emails",
    "alert_autocare": "Autocare alerts", "autocare": "Autocare", "autocare_hidden": "Autocare services",
    "autocare_lookup": "Find my car",
    "reviews": "Reviews",
}
SWITCHES = ("alert_enquiry", "alert_reservation", "alert_valuation", "alert_aftersale", "alert_sourcing", "alert_autocare", "customer_emails", "autocare", "autocare_lookup")
LINKS = ("instagram", "facebook", "tiktok", "youtube")
REQUIRED = ("hours", "phone", "email")  # the website can't show these blank
MAX_LENGTH = 200
MAX_ANNOUNCEMENT = 160

_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_PHONE = re.compile(r"[0-9+ ]+")
_HTTPS = re.compile(r"https://\S{3,}")
_PATH = re.compile(r"/(?!/)\S*")  # a page on the website: starts with one slash
_TIME = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
_IDS = re.compile(r"[a-z-]+(,[a-z-]+)*")


def _date(v: str, label: str) -> str:
    if not _DATE.fullmatch(v):
        raise ValueError(f"{label} must be a date.")
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"{label} isn't a real date.") from None
    return v


def _clean_hours(v: str) -> str:
    """Opening hours sent as JSON: every day open/close times, or null for closed."""
    try:
        h = json.loads(v)
    except ValueError:
        raise ValueError("The opening hours didn't come through properly. Reload the page and try again.") from None
    if not isinstance(h, dict) or set(h) != set(DAYS):
        raise ValueError("Opening hours need an entry for every day of the week.")
    out = {}
    for d in DAYS:
        day = h[d]
        if day is None:
            out[d] = None
            continue
        if not (isinstance(day, list) and len(day) == 2 and all(isinstance(t, str) and _TIME.fullmatch(t) for t in day)):
            raise ValueError(f"Pick an opening and closing time for {d.title()}, or mark it closed.")
        if day[0] >= day[1]:
            raise ValueError(f"On {d.title()} the closing time must be after the opening time.")
        out[d] = day
    if all(v is None for v in out.values()):
        raise ValueError("At least one day must be open.")
    return json.dumps(out, separators=(",", ":"))


def _clean_closed(v: str) -> str:
    """Holiday closures sent as JSON: [{"date": "YYYY-MM-DD", "note": "..."}], sorted, no repeats."""
    try:
        items = json.loads(v or "[]")
    except ValueError:
        raise ValueError("The closed dates didn't come through properly. Reload the page and try again.") from None
    if not isinstance(items, list):
        raise ValueError("Closed dates must be a list.")
    if len(items) > MAX_CLOSED_DATES:
        raise ValueError(f"Keep it to {MAX_CLOSED_DATES} closed dates or fewer. Remove ones that have passed.")
    seen, out = set(), []
    for it in items:
        if not isinstance(it, dict):
            raise ValueError("Each closed date needs a date.")
        d = _date(str(it.get("date") or "").strip(), "Each closed date")
        note = str(it.get("note") or "").strip()
        if len(note) > 60:
            raise ValueError("Keep each closed date's note to 60 characters.")
        if d in seen:
            continue
        seen.add(d)
        out.append({"date": d, "note": note})
    out.sort(key=lambda x: x["date"])
    return json.dumps(out, separators=(",", ":"))


def _clean_reviews(v: str) -> str:
    """Customer reviews sent as JSON: [{"name": "Jo", "stars": 5, "text": "..."}], kept in the order sent."""
    try:
        items = json.loads(v or "[]")
    except ValueError:
        items = None
    if not isinstance(items, list) or not all(isinstance(it, dict) for it in items):
        raise ValueError("The reviews didn't come through properly. Reload the page and try again.")
    if len(items) > MAX_REVIEWS:
        raise ValueError(f"Keep it to {MAX_REVIEWS} reviews or fewer.")
    out = []
    for n, it in enumerate(items, 1):
        name, stars, text = str(it.get("name") or "").strip(), it.get("stars"), str(it.get("text") or "").strip()
        if not name or not text:
            raise ValueError(f"Review {n} needs the customer's name and their words.")
        if len(name) > 60:
            raise ValueError(f"Keep the name on review {n} to 60 characters.")
        if len(text) > MAX_REVIEW_TEXT:
            raise ValueError(f"Keep review {n} to {MAX_REVIEW_TEXT} characters.")
        if type(stars) is not int or not 1 <= stars <= 5:
            raise ValueError(f"Pick 1 to 5 stars for review {n}.")
        out.append({"name": name, "stars": stars, "text": text})
    return json.dumps(out, separators=(",", ":"), ensure_ascii=False)


def _table(conn) -> str:
    return f'"{website_schema(conn)}"."SiteSetting"'


def ready(conn) -> bool:
    """Whether the website's settings table is in this database (it is once its migration has run)."""
    r = conn.execute("SELECT to_regclass(?) AS t", (_table(conn),)).fetchone()
    return bool(r and r["t"])


def clean(data: dict, defaults: dict = DEFAULTS) -> dict:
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
        limit = MAX_ANNOUNCEMENT if key == "announcement" else 4000 if key in ("hours", "closed_dates", "autocare_hidden") else 50000 if key == "reviews" else MAX_LENGTH
        if len(v) > limit:
            raise ValueError(f"{label} must be {limit} characters or fewer.")
        if not v and key in REQUIRED:
            raise ValueError(f"{label} can't be blank. Use Reset to default to go back to {defaults[key]}.")
        if v and key in ("phone", "whatsapp") and not _PHONE.fullmatch(v):
            raise ValueError(f"{label} can use only numbers, spaces and a + sign.")
        if v and key in ("email", "alert_email") and not _EMAIL.fullmatch(v):
            raise ValueError("That email address doesn't look right.")
        if v and key in LINKS and not _HTTPS.fullmatch(v):
            raise ValueError(f"{label} must be a full link starting https://, or left blank.")
        if v and key == "announcement_link" and not (_PATH.fullmatch(v) or _HTTPS.fullmatch(v)):
            raise ValueError("The announcement link must be a page on the website (starting /) or a full https:// link.")
        if v and key == "autocare_hidden" and not _IDS.fullmatch(v):
            raise ValueError("The Autocare services didn't come through properly. Reload the page and try again.")
        if key == "hours":
            v = _clean_hours(v)
        elif key == "closed_dates":
            v = _clean_closed(v)
        elif key == "reviews":
            v = _clean_reviews(v)
        elif key in SWITCHES and v not in ("on", "off"):
            raise ValueError(f"{label} must be on or off.")
        elif key == "announcement_style" and v not in ANNOUNCEMENT_STYLES:
            raise ValueError("Pick dark, cyan or red for the announcement colour.")
        elif key in ("announcement_from", "announcement_until") and v:
            v = _date(v, label)
        out[key] = v
    start = out.get("announcement_from", "")
    end = out.get("announcement_until", "")
    if start and end and end < start:
        raise ValueError("The announcement's end date must be on or after its start date.")
    return out


def current(conn) -> dict:
    """Every setting, its stored value if it has one, otherwise its default."""
    stored = {}
    if ready(conn):
        stored = {r["key"]: r["value"] for r in conn.execute(f"SELECT key, value FROM {_table(conn)}").fetchall()}
    return {k: stored.get(_prefix(conn) + k, d) for k, d in defaults(conn).items()}


def save(conn, data: dict) -> dict:
    if not ready(conn):
        raise ValueError("The website's settings table isn't in this database yet, so they can't be saved here.")
    standard, prefix = defaults(conn), _prefix(conn)
    values = clean(data, standard)
    with conn:
        for key, value in values.items():
            if value == standard[key]:
                conn.execute(f"DELETE FROM {_table(conn)} WHERE key = ?", (prefix + key,))
            else:
                conn.execute(f'INSERT INTO {_table(conn)} (key, value, "updatedAt") VALUES (?, ?, now()) '
                             'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()',
                             (prefix + key, value))
    return current(conn)


def register(app, db) -> None:
    @app.get("/api/dealer/website/settings")
    def get_settings(conn=Depends(db)):
        return {"settings": current(conn), "defaults": defaults(conn), "ready": ready(conn)}

    @app.put("/api/dealer/website/settings")
    def put_settings(body: dict, conn=Depends(db)):
        try:
            out = save(conn, body)
        except ValueError as e:
            raise HTTPException(400, str(e)) from None
        return {"settings": out, "defaults": defaults(conn), "ready": True, "message": "Website settings saved."}
