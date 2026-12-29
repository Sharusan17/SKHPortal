"""ACE's email signature: the same for everyone at ACE, with the sender's own first and last name.

Emails sent from the admin get it with the logo (html). A person's own email app only takes plain text, so
there it's the same words without the logo (text). SKH's people write their own (users.signature).
"""
from __future__ import annotations

import base64
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import quote

import site_info as site
import site_settings

ROLE = "Sales Team"
WEBSITE = "www.4c3.co.uk/prestige"
ADDRESS = "Unit E1 11, 17 Fowler Rd, Ilford, IG6 3UJ"  # as on ACE's website (apps/web/sites/ace/brand.ts)
DAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
NOTE = "Please note: If you email outside of my working hours, I'll respond as soon as possible on my next working day."
LOGO = Path(__file__).with_name("ace_signature.png")
LOGO_ID = "ace-signature"  # what the email's <img> calls the attached logo


def used_by(biz) -> bool:
    return biz.key == site.ACE.key


def _name(person: dict) -> str:
    """Their first and last name. An owner who hasn't filled theirs in is only called "Owner"."""
    name = " ".join(f"{person.get('first_name') or ''} {person.get('last_name') or ''}".split()) or str(person.get("name") or "").strip()
    return site.ACE.name if not name or (person.get("owner") and name == "Owner") else name


def _contacts(conn) -> list[tuple[str, str, str, str]]:
    """(picture, label, words, link). The email and phones are the ones on the Website page; a blank one is left out."""
    now = site_settings.current(conn)
    email, phone, whatsapp = (str(now.get(k) or "").strip() for k in ("email", "phone", "whatsapp"))
    rows = [("\U0001F4E7", "Email", email, f"mailto:{email}"),
            ("\U0001F4DE", "Direct", phone, "tel:" + re.sub(r"[^\d+]", "", phone)),
            ("\U0001F4DE", "WhatsApp", whatsapp, "https://wa.me/" + re.sub(r"^0(?!0)", "44", re.sub(r"\D", "", whatsapp))),
            ("\U0001F310", "Website", WEBSITE, f"https://{WEBSITE}"),
            ("\U0001F4CD", "Address", ADDRESS, "https://www.google.com/maps/search/?api=1&query=" + quote(ADDRESS))]
    return [r for r in rows if r[2]]


def _clock(hhmm: str) -> str:
    h, m = hhmm.split(":")
    return f"{int(h) % 12 or 12}:{m}{'am' if int(h) < 12 else 'pm'}"


def _hours(conn) -> list[str]:
    """The Website page's opening hours: days in a row with the same times share a line, and the closed ones go last."""
    week = json.loads(site_settings.current(conn)["hours"])
    runs, closed = [], []
    for i, (key, day) in enumerate(zip(site_settings.DAYS, DAY_NAMES)):
        times = week.get(key)
        if not times:
            closed.append(f"{day}s")
        elif runs and runs[-1][2] == times and runs[-1][1] == i - 1:
            runs[-1][1] = i
        else:
            runs.append([i, i, times])
    lines = [f"{DAY_NAMES[a]}{f' \u2013 {DAY_NAMES[b]}' if b > a else ''} | {_clock(t[0])} \u2013 {_clock(t[1])}" for a, b, t in runs]
    return [*lines, f"Closed {', '.join(closed)}{' & ' if closed else ''}Bank Holidays"]


def text(conn, person: dict) -> str:
    return "\n".join(["Kind Regards,", "", _name(person), ROLE, "", *(f"{label}: {words}" for _, label, words, _ in _contacts(conn)),
                      "", "Working Hours", *_hours(conn), "", NOTE])


def html(conn, person: dict, logo: str = f"cid:{LOGO_ID}") -> str:
    para = '<p style="margin:0 0 14px">'
    rows = "<br>".join(f'{pic} <b>{label}:</b> <a href="{escape(link)}" style="color:#1155cc">{escape(words)}</a>'
                       for pic, label, words, link in _contacts(conn))
    return (f'<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#000">'
            f'<p style="margin:0 0 14px;font-size:16px">Kind Regards,</p>{para}{escape(_name(person))}<br><b>{ROLE}</b></p>'
            f"{para}{rows}</p>{para}<b>Working Hours</b><br>{'<br>'.join(escape(h) for h in _hours(conn))}</p>{para}<i>{escape(NOTE)}</i></p>"
            f'<img src="{logo}" alt="ACE Prestige Motors, {WEBSITE}" width="420" style="display:block;width:420px;max-width:100%;height:auto;border:0"></div>')


def preview(conn, person: dict) -> str:
    """The same, with the logo inside it, to show on a page."""
    return html(conn, person, f"data:image/png;base64,{base64.b64encode(LOGO.read_bytes()).decode()}")


def dress(conn, person: dict, body: str) -> dict:
    """What an email from this person carries besides its address and subject."""
    letter = escape(body).replace("\r\n", "\n").replace("\n", "<br>")
    return {"text": f"{body}\n\n{text(conn, person)}",
            "html": f'<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#000">{letter}</div><br>{html(conn, person)}',
            "attachments": [{"filename": "ace-prestige-motors.png", "content": base64.b64encode(LOGO.read_bytes()).decode(),
                             "content_type": "image/png", "content_id": LOGO_ID}]}
