"""Customer reviews: read and shown or hidden for ACE only, never changed."""
import uuid
from dataclasses import replace

import pytest

import reviews
import site_info as site
import users
import web_inbox as wi
from test_web_inbox import SITE_SQL, _add, conn, core, _db_url  # noqa: F401

REVIEW_SQL = """CREATE TABLE "{s}"."Review" (id TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), area TEXT NOT NULL,
  service TEXT, name TEXT NOT NULL, stars INTEGER NOT NULL, text TEXT NOT NULL, contact TEXT NOT NULL,
  "agreedAt" TIMESTAMP(3) NOT NULL DEFAULT now(), status TEXT NOT NULL DEFAULT 'new');"""
ONE = {"id": "a", "area": "autocare", "service": "Full valet", "name": "Test Person", "stars": 2, "text": "Late, but a good job.",
       "contact": "07700900123", "createdAt": "2027-01-01 10:00"}


def _ace(conn):
    conn.biz = replace(site.ACE, site_schema=conn.biz.site_schema)
    return conn


def test_show_and_hide(conn):  # noqa: F811
    _ace(conn)
    assert reviews.everything(conn)["ready"] is False  # the website hasn't made the table yet
    assert wi.counts(conn) == {"ready": True, "open": 0, "by_kind": {}}
    conn.executescript(REVIEW_SQL.format(s=conn.biz.site_schema))
    _add(conn, "Review", ONE)
    assert wi.counts(conn) == {"ready": True, "open": 1, "by_kind": {"review": 1}}
    out = reviews.everything(conn)
    assert out["link"].endswith("/leave-a-review")
    assert [(r["label"], r["stars"], r["contact"], r["status"]) for r in out["items"]] == [("Autocare", 2, "07700900123", "new")]
    reviews.set_status(conn, "a", "shown")
    assert wi.counts(conn)["open"] == 0
    reviews.set_status(conn, "a", "hidden")
    r = reviews.everything(conn)["items"][0]
    assert (r["status"], r["text"], r["stars"], r["name"]) == ("hidden", ONE["text"], 2, ONE["name"])
    with pytest.raises(ValueError):
        reviews.set_status(conn, "a", "five stars")
    with pytest.raises(LookupError):
        reviews.set_status(conn, "nope", "shown")


def test_not_for_skh(conn):  # noqa: F811
    conn.executescript(REVIEW_SQL.format(s=conn.biz.site_schema))
    _add(conn, "Review", ONE)
    assert reviews.everything(conn)["items"] == [] and wi.counts(conn)["open"] == 0
    with pytest.raises(LookupError):
        reviews.set_status(conn, "a", "shown")


def test_who_may_use_them():
    user, photos = {"role": "user"}, {"role": "marketer"}
    for m, p in (("GET", "/api/dealer/reviews"), ("POST", "/api/dealer/reviews/a/state")):
        assert users.decide(user, m, p, {"dealer": True})[0] == "allow"
        assert users.decide(photos, m, p, {"dealer": True})[0] == "deny"
    assert users.decide(user, "POST", "/api/dealer/reviews/a/state", {"dealer": False})[0] == "deny"
