"""Website inbox: enquiries and £99 reservations sent from the ACE Prestige Motors website.

The website (apps/api, Prisma) stores them in its own "Enquiry" and "Reservation" tables in the
shared database, the same schema listings.py publishes cars into. This module reads them for the
dealer kit and changes only their status: an enquiry is "new" or "done"; a reservation is
"pending", "confirmed" or "cancelled".

Customers may attach photos to an enquiry (website table "EnquiryPhoto"); the inbox lists their ids
and serves them at /api/dealer/inbox/photo/{id}, so they are only visible inside the dealer kit.

Routes sit under /api/dealer/inbox. Reading is open to users; changing a status is a reply to a
customer, not a change to the books, so users with the dealer area switched on do it straight
away (see users.decide).
"""
from __future__ import annotations

from fastapi import Depends, HTTPException
from fastapi.responses import Response

from listings import website_schema

ENQUIRY_STATUSES = ("new", "done")
RESERVATION_STATUSES = ("pending", "confirmed", "cancelled")
KINDS = ("all", "valuation", "aftersale", "car", "general", "reservation")
SHOW = ("open", "done", "all")

# How the website's division field reads in the inbox.
LABELS = {
    "valuation": "Valuation",
    "aftersale": "After sale",
    "car": "Car enquiry",
    "general": "General",
    "reservation": "Reservation",
}


def _t(name: str) -> str:
    return f'"{website_schema()}"."{name}"'


def ready(conn) -> bool:
    r = conn.execute("SELECT to_regclass(?) AS a, to_regclass(?) AS b",
                     (_t("Enquiry"), _t("Reservation"))).fetchone()
    return bool(r and r["a"] and r["b"])


def _photos_ready(conn) -> bool:
    r = conn.execute("SELECT to_regclass(?) AS a", (_t("EnquiryPhoto"),)).fetchone()
    return bool(r and r["a"])


def _photo_ids(conn) -> dict[str, list[str]]:
    """Photo ids per enquiry, oldest first (the website adds them in the order the customer chose)."""
    if not _photos_ready(conn):
        return {}
    out: dict[str, list[str]] = {}
    for r in conn.execute(f'SELECT id, "enquiryId" AS eid FROM {_t("EnquiryPhoto")} ORDER BY "createdAt", id').fetchall():
        out.setdefault(r["eid"], []).append(r["id"])
    return out


def photo(conn, photo_id: str) -> tuple[str, bytes]:
    """One customer photo (mime type, bytes). Only ever served to the dealer kit."""
    if not _photos_ready(conn):
        raise LookupError("Photo not found.")
    r = conn.execute(f'SELECT mime, data FROM {_t("EnquiryPhoto")} WHERE id = ?', (photo_id,)).fetchone()
    if not r:
        raise LookupError("Photo not found.")
    return r["mime"], bytes(r["data"])


def _kind(division: str | None, vehicle_id: str | None) -> str:
    d = (division or "general").lower()
    if d in ("valuation", "aftersale"):
        return d
    if vehicle_id:
        return "car"
    return "general" if d == "general" else d


def _when(v) -> str | None:
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v else None)


def _vehicle(row) -> dict | None:
    if not row["v_slug"]:
        return None
    return {"name": row["v_name"], "slug": row["v_slug"], "price": row["v_price"],
            "url": f"/prestige/stock/{row['v_slug']}"}


def _enquiries(conn) -> list[dict]:
    rows = conn.execute(
        f'SELECT e.id, e."createdAt" AS created, e.name, e.email, e.phone, e.division, e.message, '
        f'e.status, e."vehicleId" AS vehicle_id, v.name AS v_name, v.slug AS v_slug, v.price AS v_price '
        f'FROM {_t("Enquiry")} e LEFT JOIN {_t("Vehicle")} v ON v.id = e."vehicleId"'
    ).fetchall()
    pics = _photo_ids(conn)
    out = []
    for r in rows:
        kind = _kind(r["division"], r["vehicle_id"])
        out.append({
            "type": "enquiry", "id": r["id"], "kind": kind, "label": LABELS.get(kind, kind.title()),
            "created_at": _when(r["created"]), "name": r["name"], "email": r["email"], "phone": r["phone"],
            "message": r["message"], "status": r["status"] or "new",
            "open": (r["status"] or "new") == "new", "vehicle": _vehicle(r),
            "photos": pics.get(r["id"], []),
        })
    return out


def _reservations(conn) -> list[dict]:
    rows = conn.execute(
        f'SELECT r.id, r."createdAt" AS created, r.ref, r.name, r.email, r.phone, r.amount, r.status, '
        f'v.name AS v_name, v.slug AS v_slug, v.price AS v_price '
        f'FROM {_t("Reservation")} r LEFT JOIN {_t("Vehicle")} v ON v.id = r."vehicleId"'
    ).fetchall()
    out = []
    for r in rows:
        car = r["v_name"] or "a car"
        out.append({
            "type": "reservation", "id": r["id"], "kind": "reservation", "label": LABELS["reservation"],
            "created_at": _when(r["created"]), "name": r["name"], "email": r["email"], "phone": r["phone"],
            "message": f"£{r['amount']} reservation on {car} (ref {r['ref']}).",
            "ref": r["ref"], "amount": r["amount"], "status": r["status"] or "pending",
            "open": (r["status"] or "pending") == "pending", "vehicle": _vehicle(r),
            "photos": [],
        })
    return out


def counts(conn) -> dict:
    """How many are waiting: new enquiries and pending reservations, in total and by kind."""
    if not ready(conn):
        return {"ready": False, "open": 0, "by_kind": {}}
    by: dict[str, int] = {}
    for m in _enquiries(conn) + _reservations(conn):
        if m["open"]:
            by[m["kind"]] = by.get(m["kind"], 0) + 1
    return {"ready": True, "open": sum(by.values()), "by_kind": by}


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
        items = [m for m in items if not m["open"]]
    items.sort(key=lambda m: m["created_at"] or "", reverse=True)
    return {"ready": True, "items": items, "counts": counts(conn)}


def set_enquiry(conn, enquiry_id: str, status: str) -> dict:
    if status not in ENQUIRY_STATUSES:
        raise ValueError("Status must be new or done.")
    if not ready(conn):
        raise LookupError("The website's inbox isn't in this database.")
    r = conn.execute(f'UPDATE {_t("Enquiry")} SET status = ? WHERE id = ? RETURNING id', (status, enquiry_id)).fetchone()
    if not r:
        raise LookupError("Message not found.")
    return {"id": enquiry_id, "status": status}


def set_reservation(conn, reservation_id: str, status: str) -> dict:
    if status not in RESERVATION_STATUSES:
        raise ValueError("Status must be pending, confirmed or cancelled.")
    if not ready(conn):
        raise LookupError("The website's inbox isn't in this database.")
    r = conn.execute(f'UPDATE {_t("Reservation")} SET status = ? WHERE id = ? RETURNING id',
                     (status, reservation_id)).fetchone()
    if not r:
        raise LookupError("Reservation not found.")
    return {"id": reservation_id, "status": status}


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
        out = run(set_enquiry, conn, enquiry_id, str(body.get("status", "")))
        return {**out, "message": "Marked as handled." if out["status"] == "done" else "Moved back to new."}

    @app.post("/api/dealer/inbox/reservation/{reservation_id}/state")
    def post_reservation_state(reservation_id: str, body: dict, conn=Depends(db)):
        out = run(set_reservation, conn, reservation_id, str(body.get("status", "")))
        return {**out, "message": {"confirmed": "Reservation confirmed.", "cancelled": "Reservation cancelled.",
                                   "pending": "Reservation moved back to pending."}[out["status"]]}
