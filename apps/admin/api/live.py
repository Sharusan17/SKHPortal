"""What's new, for the page to check every few seconds: GET /api/live.

`items` are the things waiting for this person: new website messages and £99 reservations, changes a
user has asked an admin to approve, and flags with a question put to them. The page shows the ones it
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

import flags
import users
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


def _requests(conn, person: dict) -> list[dict]:
    if person["role"] != "admin":
        return []
    return [{"id": f"request:{r['id']}", "kind": "request", "title": "Waiting for your approval",
             "text": _short(f"{r['user_name']}: {r['summary']}"), "link": "/admin/approvals", "at": r["created_at"]}
            for r in conn.execute("SELECT id, user_name, summary, created_at FROM change_requests "
                                  "WHERE status = 'pending' ORDER BY id DESC LIMIT ?", (MAX_ITEMS,))]


def _flags(conn, person: dict) -> list[dict]:
    return [{"id": f"flag:{f['txn_id']}:{f['comment_id']}", "kind": "flag",
             "title": f"{f['author_name']} asked you about an expense", "text": _short(f["body"]),
             "link": f"/admin/expense/{f['txn_id']}", "at": f["created_at"]}
            for f in flags.questions_for(conn, person.get("email") or "")]


def news(conn, person: dict, perms: dict) -> tuple[list[dict], str]:
    """The items for this person, newest first, and a mark that changes when the website's messages do."""
    items, mark = _requests(conn, person) + _flags(conn, person), ""
    if person["role"] == "admin" or perms.get("dealer", True):
        messages, mark = web_inbox.waiting(conn, MAX_ITEMS)
        items += [{**m, "text": _short(m["text"])} for m in messages]
    items.sort(key=lambda i: i["at"] or "", reverse=True)
    return items[:MAX_ITEMS], mark


def register(app, db, me, permissions, changes: Changes) -> None:
    @app.get("/api/live")
    def get_live(request: Request, conn=Depends(db)):
        stamp = changes.by_others(tab_of(request))  # read first: a change during the look counts next time
        items, mark = news(conn, me(request), permissions())
        return {"items": items, "stamp": f"{stamp}/{mark}"}
