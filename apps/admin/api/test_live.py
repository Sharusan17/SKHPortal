"""Live updates: what each person is told about, and when a page is told to load again."""
from __future__ import annotations

import alerts
import flags
import live
import users
import web_inbox as wi
from test_add_car import CAR, books  # noqa: F401 (the fixture)
from test_web_inbox import _add, conn  # noqa: F401 (the fixture)

ADMIN = {"role": "admin", "email": "boss@x.test", "name": "Boss"}
USER = {"role": "user", "email": "sam@x.test", "name": "Sam"}


def _ready(conn):
    users.ensure(conn)
    alerts.ensure(conn)
    flags.ensure(conn)


def _kinds(conn, person):
    return [i["kind"] for i in live.news(conn, person)[0]]


def test_website_messages(conn):  # noqa: F811
    _ready(conn)
    assert live.news(conn, ADMIN)[0] == []
    before = live.news(conn, ADMIN)[1]
    _add(conn, "Vehicle", {"id": "v1", "slug": "rr", "name": "Range Rover Sport", "price": 44750})
    _add(conn, "Enquiry", {"id": "e1", "name": "Ali", "email": "a@x.test", "message": "Is it\nstill there? " + "x" * 300,
                           "vehicleId": "v1", "createdAt": "2026-12-02 10:00"})
    _add(conn, "Enquiry", {"id": "e2", "name": "Jo", "email": "j@x.test", "message": "Done", "status": "replied"})
    _add(conn, "Reservation", {"id": "r1", "ref": "ACE-1", "name": "Kim", "email": "k@x.test", "phone": "07000000000",
                               "vehicleId": "v1", "createdAt": "2026-12-04 10:00"})
    items, mark = live.news(conn, ADMIN)
    assert [i["id"] for i in items] == ["reservation:r1", "enquiry:e1"]  # newest first, handled ones left out
    assert items[0]["title"] == "New reservation: Range Rover Sport" and "£99" in items[0]["text"]
    assert items[1]["title"] == "New car enquiry: Range Rover Sport"
    assert items[1]["text"].startswith("Ali: Is it still there?") and len(items[1]["text"]) <= 140
    assert items[1]["at"] == "2026-12-02T10:00:00+00:00"
    assert mark != before
    assert _kinds(conn, USER) == ["reservation", "inbox"]  # everyone is told, whatever their role
    assert items[0]["message"] == {"type": "reservation", "id": "r1", "kind": "reservation", "name": "Kim", "phone": "07000000000",
                                   "status": "pending", "ref": "ACE-1", "vehicle": {"name": "Range Rover Sport"}}
    alerts.save_prefs(conn, USER, {"messages": False})
    assert _kinds(conn, USER) == ["reservation"] and len(_kinds(conn, ADMIN)) == 2  # their own choice only
    wi.set_enquiry(conn, "e1", "replied")
    wi.set_reservation(conn, "r1", "confirmed")
    assert _kinds(conn, ADMIN) == []
    past = {i["id"]: i["state"] for i in live.history(conn, ADMIN)}  # still there to look back on
    assert past == {"reservation:r1": "Confirmed", "enquiry:e1": "Replied", "enquiry:e2": "Replied"}


def test_requests_and_flags(conn):  # noqa: F811
    _ready(conn)
    users.queue(conn, USER, "POST", "/api/expenses", "", "application/json", b"{}")
    assert _kinds(conn, ADMIN) == ["request"] and _kinds(conn, USER) == []  # not the person who asked
    other = live.news(conn, {"role": "user", "email": "jo@x.test", "name": "Jo"})[0]
    assert [i["kind"] for i in other] == ["request"] and other[0]["link"] == ""  # told, but only an admin can open it
    with conn:
        t = conn.execute("INSERT INTO transactions (date, description, amount, row_hash) VALUES ('2026-12-01', 'Parts', -20, 'x1') "
                         "RETURNING id").fetchone()["id"]
    everyone = [{"email": "sam@x.test", "name": "Sam"}, {"email": "boss@x.test", "name": "Boss"}]
    flags.add_comment(conn, t, ADMIN, "What was this for?", "sam@x.test", everyone)
    first = live.news(conn, USER)[0]
    assert [(i["kind"], i["title"], i["link"]) for i in first] == [
        ("flag", "Boss asked you about an expense", f"/admin/expense/{t}")]
    flags.add_comment(conn, t, USER, "Brake pads")
    assert _kinds(conn, USER) == []  # answered
    assert [i["kind"] for i in live.history(conn, USER)] == ["flag"]
    flags.add_comment(conn, t, ADMIN, "For which car?", "sam@x.test", everyone)
    assert live.news(conn, USER)[0][0]["id"] != first[0]["id"]  # a new question is a new notification


def test_changes_count_everyone_elses():
    c = live.Changes()
    a = c.by_others("a")
    c.add("a")
    assert c.by_others("a") == a and c.by_others("b") != a
    c.add("b")
    assert c.by_others("a") != a
    for i in range(live.MAX_TABS + 20):
        c.add(f"t{i}")
    assert len(c.tabs) == live.MAX_TABS


def test_through_the_api(books):  # noqa: F811
    api, _ = books

    def stamp(tab):
        return api.get("/api/live", headers={"X-Tab": tab}).json()["stamp"]

    mine, theirs = stamp("me"), stamp("them")
    api.post("/api/invoices/totals", json={}, headers={"X-Tab": "me"})
    assert stamp("them") == theirs  # only worked something out
    assert api.post("/api/cars", json=CAR, headers={"X-Tab": "me"}).status_code == 200
    assert stamp("me") == mine  # its own change
    assert stamp("them") != theirs


def test_users_may_ask():
    perms = {k: True for k in users.PERMISSIONS}
    assert users.decide({"role": "user"}, "GET", "/api/live", perms) == ("allow", "")
    assert users.is_lookup("POST", "/api/sale-preview") and users.is_lookup("POST", "/api/lookup/hmrc")
    assert not users.is_lookup("POST", "/api/expenses") and not users.is_lookup("DELETE", "/api/invoices/totals")
