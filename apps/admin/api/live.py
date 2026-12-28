"""What's new, for the page to check every few seconds: GET /api/live.

`items` are the things waiting: new website messages and £99 reservations, changes a user has asked an admin to
approve, and flags with a question put to this person. Everyone gets them whatever their role, less the kinds they
have switched off (alerts.py). The page shows the ones it
hasn't shown before as notifications.

`stamp` changes when something changed that this browser tab didn't do itself, so the page knows to load
again. Changes made in the admin are counted here in memory (it runs as one process; a restart starts a
new stamp), and the website's own tables are looked at for new messages.
"""
from __future__ import annotations

import threading
import uuid
from collections import OrderedDict

from fastapi import Depends, Request

import alerts
import flags
import web_inbox

MAX_ITEMS = 40
MAX_TABS = 500


class Changes:
    """How many changes have been saved, and how many of them each browser tab made."""

    def __init__(self) -> None:
        self.start, self.total, self.tabs = uuid.uuid4().hex[:8], 0, OrderedDict()
        self.lock = threading.Lock()

    def add(self, tab: str) -> None:
        with self.lock:
            self.total += 1
            if tab:
                self.tabs[tab] = self.tabs.pop(tab, 0) + 1
                while len(self.tabs) > MAX_TABS:
                    self.tabs.popitem(last=False)

    def by_others(self, tab: str) -> str:
        with self.lock:
            return f"{self.start}.{self.total - self.tabs.get(tab, 0)}"


def tab_of(request: Request) -> str:
    return (request.headers.get("x-tab") or "")[:40]


def _short(text, most: int = 140) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= most else text[:most - 1].rstrip() + "…"


def _request_item(r, admin: bool) -> dict:
    """Only an admin has somewhere to open it: a user's Approvals page shows their own requests."""
    return {"id": f"request:{r['id']}", "kind": "request",
            "title": "Waiting for your approval" if admin else "Waiting for an admin's approval",
            "text": _short(f"{r['user_name']}: {r['summary']}"), "link": "/admin/approvals" if admin else "",
            "at": r["created_at"]}


def _requests(conn, person: dict, past: bool = False) -> list[dict]:
    """Everyone hears about a request except the person who made it. Only an admin can approve one."""
    pending = "" if past else "AND status = 'pending'"
    rows = conn.execute("SELECT id, user_name, summary, created_at, status FROM change_requests "
                        f"WHERE user_email <> ? {pending} ORDER BY id DESC LIMIT ?",
                        ((person.get("email") or "").lower(), MAX_ITEMS)).fetchall()
    return [{**_request_item(r, person["role"] == "admin"), "state": r["status"].capitalize()} for r in rows]


def _flag_item(f: dict) -> dict:
    return {"id": f"flag:{f['txn_id']}:{f['comment_id']}", "kind": "flag",
            "title": f"{f['author_name']} asked you about an expense", "text": _short(f["body"]),
            "link": f"/admin/expense/{f['txn_id']}", "at": f["created_at"], "state": f.get("state", "")}


def _wanted(conn, person: dict, items: list[dict]) -> list[dict]:
    want = alerts.prefs(conn, person)
    items = [i for i in items if want[alerts.KINDS[i["kind"]]]]
    items.sort(key=lambda i: i["at"] or "", reverse=True)
    return items[:MAX_ITEMS]


def news(conn, person: dict) -> tuple[list[dict], str]:
    """The items for this person, newest first, and a mark that changes when the website's messages do."""
    messages, mark = web_inbox.waiting(conn, MAX_ITEMS)
    items = _requests(conn, person) + [_flag_item(f) for f in flags.questions_for(conn, person.get("email") or "")]
    return _wanted(conn, person, items + [{**m, "text": _short(m["text"])} for m in messages]), mark


def history(conn, person: dict) -> list[dict]:
    """The latest notifications whether or not they've been dealt with, each saying where it stands."""
    messages, _ = web_inbox.waiting(conn, MAX_ITEMS, past=True)
    items = _requests(conn, person, past=True) + [_flag_item(f) for f in flags.asked(conn, person.get("email") or "", MAX_ITEMS)]
    return _wanted(conn, person, items + [{**m, "text": _short(m["text"])} for m in messages])


def request_made(pool, person: dict, req: dict) -> None:
    """Tell everyone's devices that someone has asked for a change."""
    alerts.send_soon(pool, lambda admin: _request_item(req, admin), "request", but=(person.get("email") or "").lower())


def question_asked(pool, conn, txn_id: int, email: str) -> None:
    """Tell the person a question on a flag was just put to."""
    email = str(email or "").strip().lower()
    if not email:
        return
    try:
        for f in flags.questions_for(conn, email):
            if f["txn_id"] == txn_id:
                alerts.send_soon(pool, lambda admin, f=f: _flag_item(f), "flag", only=email)
    except Exception as e:  # the comment is saved either way
        print(f"alerts failed: {type(e).__name__}", flush=True)


def register(app, db, me, changes: Changes) -> None:
    @app.get("/api/live")
    def get_live(request: Request, conn=Depends(db)):
        stamp = changes.by_others(tab_of(request))  # read first: a change during the look counts next time
        items, mark = news(conn, me(request))
        return {"items": items, "stamp": f"{stamp}/{mark}"}
