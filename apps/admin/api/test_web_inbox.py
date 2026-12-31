"""Website inbox: who can use the routes, and reading and updating the website's enquiries."""
from __future__ import annotations

import uuid
from dataclasses import replace

import pytest
from fastapi import FastAPI

import core
import users
import web_inbox as wi
from test_investments import _db_url


def test_routes_and_who_can_use_them():
    app = FastAPI()

    def fake_db():
        yield None

    wi.register(app, fake_db)
    paths = {r.path for r in app.routes}
    for p in ("/api/dealer/inbox", "/api/dealer/inbox/count", "/api/dealer/inbox/enquiry/{enquiry_id}/state",
              "/api/dealer/inbox/reservation/{reservation_id}/state", "/api/dealer/inbox/photo/{photo_id}"):
        assert p in paths, p
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/inbox", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/dealer/inbox/count", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/dealer/inbox/photo/p1", perms) == ("allow", "")
    eid = "3f0c2a8e-1b2c-4d5e-9f00-123456789abc"
    # Replying to a customer needs no approval...
    assert users.decide(user, "POST", f"/api/dealer/inbox/enquiry/{eid}/state", perms) == ("allow", "")
    assert users.decide(user, "POST", f"/api/dealer/inbox/reservation/{eid}/state", perms) == ("allow", "")
    # ...but not when the admin has switched the dealer area off.
    off = {**perms, "dealer": False}
    assert users.decide(user, "POST", f"/api/dealer/inbox/enquiry/{eid}/state", off)[0] == "deny"


def test_kind():
    assert wi._kind("valuation", None) == "valuation"
    assert wi._kind("aftersale", "v1") == "aftersale"
    assert wi._kind("general", "v1") == "car"
    assert wi._kind("general", None) == "general"
    assert wi._kind("finance", None) == "finance"


# ---------------------------------------------------------------- database

SITE_SQL = """
CREATE TYPE "{s}"."VehicleStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');
CREATE TABLE "{s}"."Vehicle" (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL,
  status "{s}"."VehicleStatus" NOT NULL DEFAULT 'AVAILABLE', "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now());
CREATE TABLE "{s}"."Enquiry" (
  id TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), name TEXT NOT NULL, email TEXT NOT NULL,
  phone TEXT, division TEXT NOT NULL DEFAULT 'general', message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  "vehicleId" TEXT REFERENCES "{s}"."Vehicle"(id) ON DELETE SET NULL);
CREATE TABLE "{s}"."Reservation" (
  id TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, phone TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 99, status TEXT NOT NULL DEFAULT 'pending',
  "vehicleId" TEXT NOT NULL REFERENCES "{s}"."Vehicle"(id) ON DELETE CASCADE);
CREATE TABLE "{s}"."EnquiryPhoto" (
  id TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), mime TEXT NOT NULL, data BYTEA NOT NULL,
  "enquiryId" TEXT NOT NULL REFERENCES "{s}"."Enquiry"(id) ON DELETE CASCADE);
"""


@pytest.fixture
def conn(tmp_path, monkeypatch):
    schema = f"inbox_test_{uuid.uuid4().hex[:10]}"
    site = f"site_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    c.executescript(f'CREATE SCHEMA "{site}";' + SITE_SQL.format(s=site))
    monkeypatch.delenv("ACE_URL", raising=False)
    c.biz = replace(c.biz, site_schema=site)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE; DROP SCHEMA "{site}" CASCADE')
    c.close()


def _add(conn, table, cols: dict):
    names = ", ".join(f'"{k}"' for k in cols)
    conn.execute(f'INSERT INTO "{wi.website_schema(conn)}"."{table}" ({names}) VALUES ({", ".join("?" for _ in cols)})',
                 tuple(cols.values()))


def test_inbox_reads_and_updates(conn):
    _add(conn, "Vehicle", {"id": "v1", "slug": "audi-rs6-1", "name": "Audi RS6", "price": 84950})
    _add(conn, "Enquiry", {"id": "e1", "name": "Sam", "email": "s@x.test", "division": "valuation",
                           "message": "Valuation request: SELL my car", "createdAt": "2026-12-01 10:00"})
    _add(conn, "Enquiry", {"id": "e2", "name": "Ali", "email": "a@x.test", "message": "Is it still there?",
                           "vehicleId": "v1", "createdAt": "2026-12-02 10:00"})
    _add(conn, "Enquiry", {"id": "e3", "name": "Jo", "email": "j@x.test", "division": "aftersale",
                           "message": "Service please", "status": "done", "createdAt": "2026-12-03 10:00"})
    _add(conn, "Reservation", {"id": "r1", "ref": "SKH-12345", "name": "Kim", "email": "k@x.test",
                               "phone": "07000000000", "vehicleId": "v1", "createdAt": "2026-12-04 10:00"})

    out = wi.messages(conn)
    assert out["ready"]
    assert [m["id"] for m in out["items"]] == ["r1", "e2", "e1"]  # open only, newest first
    assert out["counts"] == {"ready": True, "open": 3, "by_kind": {"reservation": 1, "car": 1, "valuation": 1}}
    car = next(m for m in out["items"] if m["id"] == "e2")
    assert car["kind"] == "car" and car["vehicle"]["url"] == "/prestige/stock/audi-rs6-1"
    assert next(m for m in out["items"] if m["id"] == "r1")["message"].startswith("£99 reservation on Audi RS6")

    assert [m["id"] for m in wi.messages(conn, "aftersale", "done")["items"]] == ["e3"]
    assert len(wi.messages(conn, show="all")["items"]) == 4

    wi.set_enquiry(conn, "e1", "done")
    wi.set_reservation(conn, "r1", "confirmed")
    assert wi.counts(conn)["open"] == 1
    wi.set_enquiry(conn, "e1", "new")
    assert wi.counts(conn)["open"] == 2

    with pytest.raises(ValueError):
        wi.set_enquiry(conn, "e1", "archived")
    with pytest.raises(LookupError):
        wi.set_reservation(conn, "nope", "cancelled")
    with pytest.raises(ValueError):
        wi.messages(conn, "spam")


def test_no_website_tables(conn, monkeypatch):
    conn.biz = replace(conn.biz, site_schema="no_such_schema")
    assert wi.messages(conn) == {"ready": False, "items": [], "counts": {"ready": False, "open": 0, "by_kind": {}}}
    assert wi.counts(conn)["open"] == 0


def test_enquiry_photos(conn):
    _add(conn, "Enquiry", {"id": "e1", "name": "Sam", "email": "s@x.test", "division": "valuation",
                           "message": "Valuation request: Sell My Car"})
    _add(conn, "Enquiry", {"id": "e2", "name": "Ali", "email": "a@x.test", "message": "Hi"})
    jpeg = b"\xff\xd8\xff\xe0fake-jpeg"
    _add(conn, "EnquiryPhoto", {"id": "p1", "enquiryId": "e1", "mime": "image/jpeg", "data": jpeg,
                                "createdAt": "2026-12-01 10:00"})
    _add(conn, "EnquiryPhoto", {"id": "p2", "enquiryId": "e1", "mime": "image/jpeg", "data": jpeg,
                                "createdAt": "2026-12-01 10:01"})
    items = {m["id"]: m for m in wi.messages(conn)["items"]}
    assert items["e1"]["photos"] == ["p1", "p2"]
    assert items["e2"]["photos"] == []
    assert wi.photo(conn, "p1") == ("image/jpeg", jpeg)
    with pytest.raises(LookupError):
        wi.photo(conn, "nope")


def test_photos_table_missing_is_fine(conn):
    conn.execute(f'DROP TABLE "{wi.website_schema(conn)}"."EnquiryPhoto"')
    _add(conn, "Enquiry", {"id": "e1", "name": "Sam", "email": "s@x.test", "message": "Hi"})
    assert wi.messages(conn)["items"][0]["photos"] == []
    with pytest.raises(LookupError):
        wi.photo(conn, "p1")


def _status(conn, vid):
    return conn.execute(f'SELECT status::text AS s FROM "{wi.website_schema(conn)}"."Vehicle" WHERE id = ?',
                        (vid,)).fetchone()["s"]


def test_enquiry_statuses(conn):
    _add(conn, "Vehicle", {"id": "v1", "slug": "golf-1", "name": "VW Golf", "price": 9000})
    for i, st in enumerate(["new", "replied", "viewing", "sold", "lost", "done"], start=1):
        _add(conn, "Enquiry", {"id": f"e{i}", "name": "Pat", "email": "p@x.test", "message": "Hi", "status": st,
                               "createdAt": f"2026-12-0{i} 10:00"})
    open_ids = {m["id"] for m in wi.messages(conn)["items"]}
    assert open_ids == {"e1", "e2", "e3"}
    assert {m["id"] for m in wi.messages(conn, show="done")["items"]} == {"e4", "e5", "e6"}
    assert wi.counts(conn)["open"] == 1  # only the new one counts for the badge
    items = {m["id"]: m for m in wi.messages(conn, show="all")["items"]}
    assert items["e6"]["status_label"] == "Replied"  # legacy done reads as replied
    assert items["e2"]["status_label"] == "Replied"
    wi.set_enquiry(conn, "e1", "sold")
    assert wi.counts(conn)["open"] == 0
    with pytest.raises(ValueError):
        wi.set_enquiry(conn, "e1", "archived")


def test_reservation_keeps_car_in_step(conn):
    _add(conn, "Vehicle", {"id": "v2", "slug": "golf-2", "name": "VW Polo", "price": 7000})
    for rid, st in (("r2", "pending"), ("r3", "confirmed")):
        _add(conn, "Reservation", {"id": rid, "ref": f"SKH-{rid}", "name": "Kim", "email": "k@x.test",
                                   "phone": "07000000000", "vehicleId": "v2", "status": st})
    _add(conn, "Reservation", {"id": "r4", "ref": "SKH-r4", "name": "Kim", "email": "k@x.test",
                               "phone": "07000000000", "vehicleId": "v2", "status": "pending"})
    wi.set_reservation(conn, "r2", "confirmed")
    assert _status(conn, "v2") == "RESERVED"
    wi.set_reservation(conn, "r2", "cancelled")  # r3 still holds the car
    assert _status(conn, "v2") == "RESERVED"
    wi.set_reservation(conn, "r3", "cancelled")
    wi.set_reservation(conn, "r4", "cancelled")
    assert _status(conn, "v2") == "AVAILABLE"

    conn.execute(f'UPDATE "{wi.website_schema(conn)}"."Vehicle" SET status = ?::"{wi.website_schema(conn)}"."VehicleStatus" WHERE id = ?', ("SOLD", "v2"))
    _add(conn, "Reservation", {"id": "r5", "ref": "SKH-r5", "name": "Kim", "email": "k@x.test",
                               "phone": "07000000000", "vehicleId": "v2", "status": "pending"})
    wi.set_reservation(conn, "r5", "confirmed")
    assert _status(conn, "v2") == "SOLD"  # a sold car is never changed by a reservation


def test_autocare_bookings_have_their_own_tab_and_words(conn):
    _add(conn, "Enquiry", {"id": "a1", "name": "Sam", "email": "s@x.test", "division": "autocare", "message": "Autocare booking request"})
    _add(conn, "Enquiry", {"id": "e1", "name": "Ali", "email": "a@x.test", "message": "Hi"})
    out = wi.messages(conn, "autocare")
    assert [(m["id"], m["kind"], m["label"], m["status_label"]) for m in out["items"]] == [("a1", "autocare", "Autocare", "New")]
    assert out["counts"]["by_kind"]["autocare"] == 1
    assert wi.set_enquiry(conn, "a1", "viewing")["message"] == "Marked as booked in."
    assert wi.messages(conn, "autocare")["items"][0]["status_label"] == "Booked in"
    assert wi.set_enquiry(conn, "a1", "sold")["message"] == "Marked as work done."
    assert wi.set_enquiry(conn, "e1", "sold")["message"] == wi.ENQUIRY_MESSAGES["sold"]
