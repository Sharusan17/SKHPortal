"""Customer reviews: sent from the "Leave us a review" page on ACE's website, checked here, then shown there.

The website (apps/api, Prisma) keeps them in its own "Review" table. The words, stars and name are the
customer's and nothing here changes them: a review can only be shown on the website or hidden. ACE only.

Routes sit under /api/dealer/reviews. Like the inbox, they're open to users with the dealer area on.
"""
from __future__ import annotations

from fastapi import Depends, HTTPException

import site_info as site
from listings import website_schema

STATUSES = ("new", "shown", "hidden")
MESSAGES = {"shown": "On the website.", "hidden": "Hidden from the website.", "new": "Moved back to new."}
AREAS = {"motors": "Prestige Motors", "autocare": "Autocare"}


def _t(conn) -> str:
    return f'"{website_schema(conn)}"."Review"'


def ready(conn) -> bool:
    """ACE's website, with its reviews table made."""
    if site.look(conn.biz) != "ace":
        return False
    r = conn.execute("SELECT to_regclass(?) AS t", (_t(conn),)).fetchone()
    return bool(r and r["t"])


def waiting(conn) -> int:
    return conn.execute(f"SELECT count(*) AS n FROM {_t(conn)} WHERE status = 'new'").fetchone()["n"] if ready(conn) else 0


def everything(conn) -> dict:
    link = site.website_path(conn.biz, "/leave-a-review")
    if not ready(conn):
        return {"ready": False, "link": link, "items": []}
    rows = conn.execute(f'SELECT id, "createdAt" AS at, area, service, name, stars, text, contact, status FROM {_t(conn)} '
                        'ORDER BY "createdAt" DESC, id').fetchall()
    return {"ready": True, "link": link, "items": [
        {"id": r["id"], "created_at": r["at"].isoformat(), "area": r["area"], "label": AREAS.get(r["area"], r["area"]),
         "service": r["service"], "name": r["name"], "stars": r["stars"], "text": r["text"], "contact": r["contact"],
         "status": r["status"]} for r in rows]}


def set_status(conn, review_id: str, status: str) -> dict:
    if status not in STATUSES:
        raise ValueError("A review can only be new, shown or hidden.")
    if not ready(conn) or not conn.execute(f"UPDATE {_t(conn)} SET status = ? WHERE id = ? RETURNING id", (status, review_id)).fetchone():
        raise LookupError("Review not found.")
    return {"id": review_id, "status": status, "message": MESSAGES[status]}


def register(app, db) -> None:
    @app.get("/api/dealer/reviews")
    def get_reviews(conn=Depends(db)):
        return everything(conn)

    @app.post("/api/dealer/reviews/{review_id}/state")
    def post_review_state(review_id: str, body: dict, conn=Depends(db)):
        try:
            return set_status(conn, review_id, str(body.get("status", "")))
        except LookupError as e:
            raise HTTPException(404, str(e)) from None
        except ValueError as e:
            raise HTTPException(400, str(e)) from None
