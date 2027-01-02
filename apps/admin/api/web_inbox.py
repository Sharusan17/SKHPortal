"""Website inbox: enquiries and £99 reservations sent from the business's car website.

The website (apps/api, Prisma) stores them in its own "Enquiry" and "Reservation" tables in the
shared database, the same schema listings.py publishes cars into. This module reads them for the
dealer kit and changes only their status: an enquiry is "new" or "done"; a reservation is
"pending", "confirmed" or "cancelled". Changing a reservation also keeps its car's website status in step
(see _sync_vehicle).

Customers may attach photos to an enquiry (website table "EnquiryPhoto"); the inbox lists their ids
and serves them at /api/dealer/inbox/photo/{id}, so they are only visible inside the dealer kit.

Routes sit under /api/dealer/inbox. Reading is open to users; changing a status is a reply to a
customer, not a change to the books, so users with the dealer area switched on do it straight
away (see users.decide).
"""
from __future__ import annotations

from datetime import timezone

from fastapi import Depends, HTTPException
from fastapi.responses import Response

import reviews
import site_info as site
from listings import website_schema

# An enquiry is new, replied, viewing (open) or sold, lost (closed). "done" is the old closed status,
# still accepted and read as "replied" (it sits under Closed, as before).
ENQUIRY_STATUSES = ("new", "replied", "viewing", "sold", "lost", "done")
OPEN_ENQUIRY = ("new", "replied", "viewing")
ENQUIRY_LABELS = {"new": "New", "replied": "Replied", "viewing": "Viewing", "sold": "Sold", "lost": "Lost",
                  "done": "Replied"}
ENQUIRY_MESSAGES = {"new": "Moved back to new.", "replied": "Marked as replied.", "viewing": "Marked as viewing.",
                    "sold": "Marked as sold.", "lost": "Marked as lost.", "done": "Marked as replied."}
RESERVATION_STATUSES = ("pending", "confirmed", "cancelled")
RESERVATION_LABELS = {"pending": "Pending", "confirmed": "Confirmed", "cancelled": "Cancelled"}
KINDS = ("all", "valuation", "aftersale", "sourcing", "autocare", "car", "general", "reservation")
# The same statuses, in words that suit a car booked in for work.
AUTOCARE_LABELS = {**ENQUIRY_LABELS, "viewing": "Booked in", "sold": "Work done", "lost": "Cancelled"}
SHOW = ("open", "done", "all")

# How the website's division field reads in the inbox.
LABELS = {
    "valuation": "Valuation",
    "aftersale": "After sale",
    "sourcing": "Car sourcing",
    "autocare": "Autocare",
    "car": "Car enquiry",
    "general": "General",
    "reservation": "Reservation",
}


def _t(conn, name: str) -> str:
    return f'"{website_schema(conn)}"."{name}"'


def ready(conn) -> bool:
    r = conn.execute("SELECT to_regclass(?) AS a, to_regclass(?) AS b",
                     (_t(conn, "Enquiry"), _t(conn, "Reservation"))).fetchone()
    return bool(r and r["a"] and r["b"])


def _photos_ready(conn) -> bool:
    r = conn.execute("SELECT to_regclass(?) AS a", (_t(conn, "EnquiryPhoto"),)).fetchone()
    return bool(r and r["a"])


def _photo_ids(conn) -> dict[str, list[str]]:
    """Photo ids per enquiry, oldest first (the website adds them in the order the customer chose)."""
    if not _photos_ready(conn):
        return {}
    out: dict[str, list[str]] = {}
    for r in conn.execute(f'SELECT id, "enquiryId" AS eid FROM {_t(conn, "EnquiryPhoto")} ORDER BY "createdAt", id').fetchall():
        out.setdefault(r["eid"], []).append(r["id"])
    return out


def photo(conn, photo_id: str) -> tuple[str, bytes]:
    """One customer photo (mime type, bytes). Only ever served to the dealer kit."""
    if not _photos_ready(conn):
        raise LookupError("Photo not found.")
    r = conn.execute(f'SELECT mime, data FROM {_t(conn, "EnquiryPhoto")} WHERE id = ?', (photo_id,)).fetchone()
    if not r:
        raise LookupError("Photo not found.")
    return r["mime"], bytes(r["data"])


def _kind(division: str | None, vehicle_id: str | None) -> str:
    d = (division or "general").lower()
    if d in ("valuation", "aftersale", "sourcing", "autocare"):
        return d
    if vehicle_id:
        return "car"
    return "general" if d == "general" else d


def _when(v) -> str | None:
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v else None)


def _vehicle(conn, row) -> dict | None:
    if not row["v_slug"]:
        return None
    return {"name": row["v_name"], "slug": row["v_slug"], "price": row["v_price"],
            "url": site.website_path(conn.biz, f"/stock/{row['v_slug']}")}


def _enquiries(conn) -> list[dict]:
    rows = conn.execute(
        f'SELECT e.id, e."createdAt" AS created, e.name, e.email, e.phone, e.division, e.message, '
        f'e.status, e."vehicleId" AS vehicle_id, v.name AS v_name, v.slug AS v_slug, v.price AS v_price '
        f'FROM {_t(conn, "Enquiry")} e LEFT JOIN {_t(conn, "Vehicle")} v ON v.id = e."vehicleId"'
    ).fetchall()
    pics = _photo_ids(conn)
    out = []
    for r in rows:
        kind = _kind(r["division"], r["vehicle_id"])
        status = r["status"] or "new"
        out.append({
            "type": "enquiry", "id": r["id"], "kind": kind, "label": LABELS.get(kind, kind.title()),
            "created_at": _when(r["created"]), "name": r["name"], "email": r["email"], "phone": r["phone"],
            "message": r["message"], "status": status, "status_label": (AUTOCARE_LABELS if kind == "autocare" else ENQUIRY_LABELS).get(status, status.title()),
            "open": status in OPEN_ENQUIRY, "vehicle": _vehicle(conn, r),
            "photos": pics.get(r["id"], []),
        })
    return out


def _reservations(conn) -> list[dict]:
    rows = conn.execute(
        f'SELECT r.id, r."createdAt" AS created, r.ref, r.name, r.email, r.phone, r.amount, r.status, '
        f'v.name AS v_name, v.slug AS v_slug, v.price AS v_price '
        f'FROM {_t(conn, "Reservation")} r LEFT JOIN {_t(conn, "Vehicle")} v ON v.id = r."vehicleId"'
    ).fetchall()
    out = []
    for r in rows:
        car = r["v_name"] or "a car"
        status = r["status"] or "pending"
        out.append({
            "type": "reservation", "id": r["id"], "kind": "reservation", "label": LABELS["reservation"],
            "created_at": _when(r["created"]), "name": r["name"], "email": r["email"], "phone": r["phone"],
            "message": f"£{r['amount']} reservation on {car} (ref {r['ref']}).",
            "ref": r["ref"], "amount": r["amount"], "status": status,
            "status_label": RESERVATION_LABELS.get(status, status.title()),
            "open": status == "pending", "vehicle": _vehicle(conn, r),
            "photos": [],
        })
    return out


def counts(conn) -> dict:
    """What the badge shows: enquiries still marked new, and reservations waiting to be confirmed
    (pending). Replied and viewing enquiries no longer count. Reviews waiting to be checked count too."""
    if not ready(conn):
        return {"ready": False, "open": 0, "by_kind": {}}
    by: dict[str, int] = {}
    for m in _enquiries(conn) + _reservations(conn):
        if (m["type"] == "enquiry" and m["status"] == "new") or (m["type"] == "reservation" and m["open"]):
            by[m["kind"]] = by.get(m["kind"], 0) + 1
    if n := reviews.waiting(conn):
        by["review"] = n
    return {"ready": True, "open": sum(by.values()), "by_kind": by}


NEW_TITLES = {"valuation": "New valuation request", "aftersale": "New aftersale request",
              "sourcing": "New car sourcing request", "autocare": "New Autocare booking", "car": "New car enquiry"}


def _utc(v) -> str | None:
    """The website's times are in UTC without saying so."""
    return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat() if v else None


def waiting(conn, most: int = 40, past: bool = False) -> tuple[list[dict], str]:
    """New enquiries and pending reservations as notifications, and a mark that changes when either list
    does. Light enough to ask for every few seconds. `past` gives the latest of each, dealt with or not.
    `message` is what the reply buttons need, the same as in the inbox."""
    if not ready(conn):
        return [], ""
    only = lambda status: "" if past else f"WHERE x.status = '{status}'"  # noqa: E731
    out = []
    for r in conn.execute(
            f'SELECT x.id, x."createdAt" AS at, x.name, x.phone, x.division, x.message, x.status, x."vehicleId" AS vid, '
            f'v.name AS car FROM {_t(conn, "Enquiry")} x LEFT JOIN {_t(conn, "Vehicle")} v ON v.id = x."vehicleId" '
            f'{only("new")} ORDER BY x."createdAt" DESC LIMIT ?', (most,)):
        kind = _kind(r["division"], r["vid"])
        title = NEW_TITLES.get(kind, "New website message")
        out.append({"id": f"enquiry:{r['id']}", "kind": "inbox", "title": title + (f": {r['car']}" if r["car"] else ""),
                    "text": f"{r['name']}: {r['message']}", "link": "/admin/inbox", "at": _utc(r["at"]),
                    "state": ENQUIRY_LABELS.get(r["status"], r["status"]),
                    "message": {"type": "enquiry", "id": r["id"], "kind": kind, "name": r["name"], "phone": r["phone"],
                                "status": r["status"], "vehicle": {"name": r["car"]} if r["car"] else None}})
    for r in conn.execute(
            f'SELECT x.id, x."createdAt" AS at, x.name, x.phone, x.amount, x.ref, x.status, v.name AS car '
            f'FROM {_t(conn, "Reservation")} x LEFT JOIN {_t(conn, "Vehicle")} v ON v.id = x."vehicleId" '
            f'{only("pending")} ORDER BY x."createdAt" DESC LIMIT ?', (most,)):
        out.append({"id": f"reservation:{r['id']}", "kind": "reservation", "title": f"New reservation: {r['car'] or 'a car'}",
                    "text": f"{r['name']}, £{r['amount']}, ref {r['ref']}", "link": "/admin/inbox", "at": _utc(r["at"]),
                    "state": RESERVATION_LABELS.get(r["status"], r["status"]),
                    "message": {"type": "reservation", "id": r["id"], "kind": "reservation", "name": r["name"],
                                "phone": r["phone"], "status": r["status"], "ref": r["ref"],
                                "vehicle": {"name": r["car"]} if r["car"] else None}})
    m = conn.execute(f'SELECT (SELECT count(*) FROM {_t(conn, "Enquiry")}) AS e, '
                     f'(SELECT max("createdAt") FROM {_t(conn, "Enquiry")}) AS el, '
                     f'(SELECT count(*) FROM {_t(conn, "Reservation")}) AS r, '
                     f'(SELECT max("createdAt") FROM {_t(conn, "Reservation")}) AS rl').fetchone()
    return out, f"{m['e']}.{_utc(m['el'])}.{m['r']}.{_utc(m['rl'])}"


def messages(conn, kind: str = "all", show: str = "open") -> dict:
    if kind not in KINDS:
        raise ValueError("Unknown kind of message.")
    if show not in SHOW:
        raise ValueError("Show must be open, done or all.")
    if not ready(conn):
        return {"ready": False, "items": [], "counts": {"ready": False, "open": 0, "by_kind": {}}}
    items = _enquiries(conn) + _reservations(conn)
    if kind != "all":
        items = [m for m in items if m["kind"] == kind]
    if show == "open":
        items = [m for m in items if m["open"]]
    elif show == "done":
        items = [m for m in items if not m["open"]]  # closed: sold, lost, handled reservations
    items.sort(key=lambda m: m["created_at"] or "", reverse=True)
    return {"ready": True, "items": items, "counts": counts(conn)}


def set_enquiry(conn, enquiry_id: str, status: str) -> dict:
    if status not in ENQUIRY_STATUSES:
        raise ValueError("Status must be new, replied, viewing, sold or lost.")
    if not ready(conn):
        raise LookupError("The website's inbox isn't in this database.")
    r = conn.execute(f'UPDATE {_t(conn, "Enquiry")} SET status = ? WHERE id = ? RETURNING id, division', (status, enquiry_id)).fetchone()
    if not r:
        raise LookupError("Message not found.")
    message = ENQUIRY_MESSAGES[status]
    if status != "new" and (r["division"] or "").lower() == "autocare":
        message = f"Marked as {AUTOCARE_LABELS[status].lower()}."
    return {"id": enquiry_id, "status": status, "message": message}


def set_reservation(conn, reservation_id: str, status: str) -> dict:
    if status not in RESERVATION_STATUSES:
        raise ValueError("Status must be pending, confirmed or cancelled.")
    if not ready(conn):
        raise LookupError("The website's inbox isn't in this database.")
    r = conn.execute(f'UPDATE {_t(conn, "Reservation")} SET status = ? WHERE id = ? RETURNING id, "vehicleId" AS vid',
                     (status, reservation_id)).fetchone()
    if not r:
        raise LookupError("Reservation not found.")
    _sync_vehicle(conn, r["vid"], status)
    return {"id": reservation_id, "status": status}


def _sync_vehicle(conn, vehicle_id: str | None, status: str) -> None:
    """A held car shows as reserved on the website. A reservation taken (pending or confirmed) holds an
    available car; cancelling it frees the car again, unless another reservation still holds it, taken
    on the website or by hand in the dealer kit.
    A sold car is never changed here."""
    if not vehicle_id:
        return
    v = conn.execute(f'SELECT status::text AS status FROM {_t(conn, "Vehicle")} WHERE id = ?', (vehicle_id,)).fetchone()
    if not v or v["status"] == "SOLD":
        return
    if status in ("pending", "confirmed") and v["status"] == "AVAILABLE":
        new = "RESERVED"
    elif status == "cancelled" and v["status"] == "RESERVED":
        held = conn.execute(f'SELECT 1 FROM {_t(conn, "Reservation")} WHERE "vehicleId" = ? '
                            "AND status IN ('pending', 'confirmed') LIMIT 1", (vehicle_id,)).fetchone()
        import jobs  # here, not at the top: jobs reads this module
        car = conn.execute("SELECT car_id FROM car_listings WHERE vehicle_id = ?", (vehicle_id,)).fetchone()
        if held or (car and car["car_id"] in jobs.reserved_cars(conn, by_hand=True)):
            return
        new = "AVAILABLE"
    else:
        return
    conn.execute(f'UPDATE {_t(conn, "Vehicle")} SET status = ?::"{website_schema(conn)}"."VehicleStatus", '
                 '"updatedAt" = now() WHERE id = ?', (new, vehicle_id))


def register(app, db) -> None:
    def run(fn, *args):
        try:
            return fn(*args)
        except LookupError as e:
            raise HTTPException(404, str(e)) from None
        except ValueError as e:
            raise HTTPException(400, str(e)) from None

    @app.get("/api/dealer/inbox")
    def get_inbox(kind: str = "all", show: str = "open", conn=Depends(db)):
        return run(messages, conn, kind, show)

    @app.get("/api/dealer/inbox/count")
    def get_inbox_count(conn=Depends(db)):
        return counts(conn)

    @app.get("/api/dealer/inbox/photo/{photo_id}")
    def get_inbox_photo(photo_id: str, conn=Depends(db)):
        mime, data = run(photo, conn, photo_id)
        # private: the browser may keep it, shared caches may not
        return Response(content=data, media_type=mime, headers={"Cache-Control": "private, max-age=86400"})

    @app.post("/api/dealer/inbox/enquiry/{enquiry_id}/state")
    def post_enquiry_state(enquiry_id: str, body: dict, conn=Depends(db)):
        return run(set_enquiry, conn, enquiry_id, str(body.get("status", "")))

    @app.post("/api/dealer/inbox/reservation/{reservation_id}/state")
    def post_reservation_state(reservation_id: str, body: dict, conn=Depends(db)):
        out = run(set_reservation, conn, reservation_id, str(body.get("status", "")))
        return {**out, "message": {"confirmed": "Reservation confirmed.", "cancelled": "Reservation cancelled.",
                                   "pending": "Reservation moved back to pending."}[out["status"]]}
