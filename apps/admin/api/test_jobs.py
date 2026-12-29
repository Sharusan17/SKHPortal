"""Jobs, checklists, leads, notes and customer pages. See test_dealer.py for the test database."""
import io
import sqlite3
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import date

import pytest
from fastapi.testclient import TestClient

import core
import dealer
import jobs
import listings
import mailer
import server
import users
import web_inbox as wi
from test_dealer import _car, _invoice
from test_site_info import CAR, both, clean_env, db, env, needs_db  # noqa: F401 (fixtures)
from test_web_inbox import _add
from test_web_inbox import conn as inbox_conn  # noqa: F401 (a business with website tables)

JO = {"name": "Jo", "email": "jo@x.test", "role": "user"}
MAX = {"name": "Max", "email": "max@x.test", "role": "user"}
TODAY = date(2026, 12, 3)


@pytest.fixture
def conn(inbox_conn):  # noqa: F811
    dealer.ensure(inbox_conn)
    jobs.ensure(inbox_conn)
    jobs.ensure(inbox_conn)  # safe on every start
    return inbox_conn


def _listed(conn, car_id, vid="v1", name="Audi RS6"):
    _add(conn, "Vehicle", {"id": vid, "slug": f"s-{vid}", "name": name, "price": 79995})
    conn.execute("INSERT INTO car_listings (car_id, title, price, published, published_at, vehicle_id) "
                 "VALUES (?, ?, 79995, 1, '2026-12-01T09:00:00', ?)", (car_id, name, vid))


def _reserve(conn, rid="r1", vid="v1", name="Ann Sample", email="ann@x.test", phone="07700 900123", **more):
    _add(conn, "Reservation", {"id": rid, "ref": f"SKH-{rid}", "name": name, "email": email, "phone": phone, "vehicleId": vid, **more})


# ---------------------------------------------------------------- who may do what

def test_work_on_jobs_needs_no_approval():
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    for method, path in (("POST", "jobs"), ("PATCH", "jobs/3"), ("POST", "jobs/3/costs"), ("POST", "jobs/3/files"),
                         ("POST", "jobs/3/parts"), ("PATCH", "jobs/3/parts/4"), ("PATCH", "jobs/3/costs/4"), ("POST", "jobs/3/time"), ("PATCH", "checks/3/pdi"),
                         ("POST", "leads"), ("PATCH", "leads/3"), ("POST", "notes"), ("PATCH", "notes/3"), ("PATCH", "people/ab12"), ("POST", "people/ab12/messages")):
        assert users.decide(user, method, f"/api/dealer/{path}", perms) == ("allow", ""), path
        assert users.decide(user, method, f"/api/dealer/{path}", {**perms, "dealer": False})[0] == "deny", path
    for path in ("jobs/3", "jobs/3/costs/4", "jobs/3/parts/4", "jobs/3/time/4", "jobs/files/3", "leads/3", "notes/3"):
        assert users.decide(user, "DELETE", f"/api/dealer/{path}", perms) == ("allow", ""), path
    assert users.decide(user, "POST", "/api/dealer/buy", perms) == ("allow", "")
    assert "jobs" in users.USER_PAGES


def test_phone_numbers_typed_differently_are_the_same():
    assert len({jobs._phone(p) for p in ("07700 900123", "+44 7700 900123", "0044 7700900123", "+44 (0)7700 900123")}) == 1
    assert jobs._phone("0000") == "" and jobs._phone(None) == ""


# ---------------------------------------------------------------- jobs

def test_a_job_from_start_to_finish(conn):
    car = _car(conn, sold=False)
    j = jobs.job_create(conn, {"car_id": car, "title": " Bumper chips ", "kind": "Paint", "due_on": "2026-12-03", "cost": "£180"}, JO)
    assert (j["title"], j["status"], j["cost"], j["stage"], j["created_by"]) == ("Bumper chips", "todo", "180.00", "In stock", "Jo")
    j = jobs.cost_add(conn, j["id"], {"label": "Clips", "amount": "12.5"})
    assert j["cost"] == "192.50" and [x["label"] for x in j["costs"]] == ["Bumper chips", "Clips"]
    j = jobs.cost_delete(conn, j["id"], j["costs"][0]["id"])
    assert j["cost"] == "12.50"
    jobs.note_create(conn, {"job_id": j["id"], "body": "Booked in"}, MAX)
    j = jobs.job_update(conn, j["id"], {"status": "done"}, MAX)
    assert j["done_by"] == "Max" and j["done_at"] and j["comments"][0]["author"] == "Max"
    assert jobs.job_board(conn)["jobs"] == [] and len(jobs.job_board(conn, "done")["jobs"]) == 1
    j = jobs.job_update(conn, j["id"], {"status": "todo"}, JO)
    assert j["done_at"] is None and j["done_by"] is None and jobs.open_count(conn) == 1
    jobs.job_delete(conn, j["id"])
    with pytest.raises(dealer.Missing):
        jobs.job_get(conn, j["id"])


@pytest.mark.parametrize("bad", [{"title": " "}, {"kind": "Magic"}, {"status": "lost"}, {"due_on": "soon"}, {"cost": "abc"}, {"cost": "-5"}])
def test_a_job_with_a_mistake_is_not_saved(conn, bad):
    car = _car(conn, sold=False)
    with pytest.raises(ValueError):
        jobs.job_create(conn, {"car_id": car, "title": "MOT", "kind": "MOT", **bad}, JO)
    assert jobs.open_count(conn) == 0


def test_the_jobs_page_counts(conn):
    stock, held, sold = _car(conn, "AA11AAA", sold=False), _car(conn, "BB22BBB", sold=False), _car(conn, "CC33CCC")
    jobs.lead_create(conn, {"car_id": held, "name": "Ann", "status": "reserved"}, JO)
    for car, kind, due in ((stock, "MOT", None), (sold, "MOT", "2026-12-02"), (held, "Valet", "2026-12-03")):
        jobs.job_create(conn, {"car_id": car, "title": kind, "kind": kind, "due_on": due}, JO)
    b = jobs.job_board(conn, today=TODAY)
    assert [(j["reg"], j["stage"], j["late"], j["due_today"]) for j in b["jobs"]] == [
        ("CC33CCC", "Sold", True, False), ("BB22BBB", "Reserved", False, True), ("AA11AAA", "In stock", False, False)]
    assert next(k for k in b["by_kind"] if k["kind"] == "MOT") == {"kind": "MOT", "stock": 1, "sold": 1}
    assert {k: v["count"] for k, v in b["todo"].items() if k != "no_cost"} == {"pdi": 2, "appraisal": 2, "v5c": 2, "photos": 2}
    assert b["todo"]["no_cost"] == 3
    jobs.check_update(conn, stock, "v5c", {"items": {"here": "ok"}}, JO)
    jobs.check_update(conn, held, "pdi", {"items": {k: "ok" for k, _ in jobs.CHECKS["pdi"][1]}}, JO)
    dealer.delivery_update(conn, sold, {"step": 5}, TODAY)
    b = jobs.job_board(conn, today=TODAY)
    assert b["todo"]["v5c"]["cars"] == [{"id": held, "reg": "BB22BBB"}] and b["todo"]["pdi"]["count"] == 0


def test_checklists_keep_everyones_ticks(conn):
    car = _car(conn, sold=False)
    jobs.check_update(conn, car, "v5c", {"items": {"here": "ok"}}, JO)
    c = jobs.check_update(conn, car, "v5c", {"items": {"reg": "issue"}, "note": "Reg is one digit out"}, MAX)
    assert (c["done"], c["total"], c["issues"], c["complete"], c["by"]) == (2, 6, 1, False, "Max")
    c = jobs.check_update(conn, car, "v5c", {"items": {k: "ok" for k, _ in jobs.CHECKS["v5c"][1]}}, JO)
    assert c["complete"] and c["done_at"] and c["note"] == "Reg is one digit out"
    assert jobs.check_update(conn, car, "v5c", {"items": {"slip": ""}}, JO)["done_at"] is None
    with pytest.raises(ValueError):
        jobs.check_update(conn, car, "v5c", {"items": {"nope": "ok"}}, JO)


def test_parts_and_time_on_a_job(conn):
    car, other = _car(conn, sold=False), _car(conn, "MA11RGN", sold=False)
    j = jobs.job_create(conn, {
        "car_id": car, "title": "Brakes", "kind": "Parts to fit", "costs": [{"label": "Fitting", "amount": "60"}],
        "parts": [{"name": " Front pads ", "part_no": "BP-1", "qty": "2", "price": "£20.50", "supplier": "Example Parts"}, {"name": "Clips"}],
        "time": [{"person": "Max", "minutes": 90}]}, JO)
    pads, clips = j["parts"]
    assert (pads["name"], pads["qty"], pads["total"], pads["status_label"]) == ("Front pads", 2, "41.00", "To order")
    assert (clips["qty"], clips["price"], clips["total"]) == (1, None, None)
    assert j["cost"] == "101.00" and j["minutes"] == 90 and j["parts_note"] == "2 parts to order"
    j = jobs.part_update(conn, j["id"], clips["id"], {"status": "ordered", "price": "4", "qty": 3})
    assert j["cost"] == "113.00" and j["parts_note"] == "1 part to order, 1 on the way"
    j = jobs.part_update(conn, j["id"], pads["id"], {"status": "fitted"})
    assert j["parts_note"] == "1 part on the way" and j["parts"][0]["price"] == "20.50"  # the rest is kept
    j = jobs.time_add(conn, j["id"], {"minutes": "30"})
    assert j["minutes"] == 120
    assert jobs.time_delete(conn, j["id"], j["time"][0]["id"])["minutes"] == 30
    second = jobs.job_create(conn, {"car_id": other, "title": "MOT", "kind": "MOT"}, JO)
    for wrong in (lambda: jobs.part_update(conn, second["id"], pads["id"], {"qty": 1}),  # another job's part
                  lambda: jobs.part_delete(conn, second["id"], pads["id"]),
                  lambda: jobs.time_delete(conn, second["id"], j["time"][-1]["id"])):
        with pytest.raises(jobs.Missing):
            wrong()
    assert jobs.job_update(conn, j["id"], {"status": "done"}, JO)["parts_note"] == ""
    assert jobs.part_delete(conn, j["id"], clips["id"])["cost"] == "101.00"
    jobs.job_delete(conn, j["id"])
    for t in ("dealer_job_parts", "dealer_job_time"):
        assert conn.execute(f"SELECT COUNT(*) AS n FROM {t}").fetchone()["n"] == 0


@pytest.mark.parametrize("bad", [{"parts": [{"name": " "}]}, {"parts": [{"name": "Pads", "qty": 0}]}, {"parts": [{"name": "Pads", "qty": "1.5"}]},
                                 {"parts": [{"name": "Pads", "price": "-1"}]}, {"parts": [{"name": "Pads", "status": "lost"}]},
                                 {"time": [{"minutes": 0}]}, {"time": [{"minutes": 6001}]}, {"costs": [{"label": "x"}]}])
def test_a_bad_line_adds_no_job(conn, bad):
    with pytest.raises(ValueError):
        jobs.job_create(conn, {"car_id": _car(conn, sold=False), "title": "Brakes", "kind": "MOT", **bad}, JO)
    assert conn.execute("SELECT COUNT(*) AS n FROM dealer_jobs").fetchone()["n"] == 0


def test_a_job_moves_to_another_car_unless_it_is_in_the_expenses(conn):
    car, other = _car(conn, sold=False), _car(conn, "MA11RGN", sold=False)
    j = jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "parts": [{"name": "Clips", "price": "5"}]}, JO)
    j = jobs.job_update(conn, j["id"], {"car_id": other}, JO)
    assert j["car_id"] == other and j["cost"] == "5.00" and not jobs.car_page(conn, car)["jobs"]
    with pytest.raises(jobs.Missing):
        jobs.job_update(conn, j["id"], {"car_id": 9999}, JO)
    txn = core.add_expense(conn, TODAY, "Paint", 5, next(iter(core.EXPENSE_TYPES)), "Cash", None, other, "", False)
    jobs.job_update(conn, j["id"], {"txn_id": txn}, JO)
    with pytest.raises(ValueError, match="expenses"):
        jobs.job_update(conn, j["id"], {"car_id": car}, JO)


def test_job_costs_and_files_leave_the_books_alone(conn):
    car = _car(conn)
    kept = _car(conn, "MA11RGN", sold=False)
    figures = lambda: [(c["id"], c["profit"]) for c in core.car_overview(conn, TODAY)]  # noqa: E731
    before, home = figures(), core.home_summary(conn, today=TODAY)["actions"]
    assert any(a["kind"] == "document" and a["car_id"] == kept for a in home)
    j = jobs.job_create(conn, {"car_id": kept, "title": "Paint", "kind": "Paint", "cost": "500"}, JO)
    jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "cost": "500", "parts": [{"name": "Bumper", "price": "300"}]}, JO)
    jobs.file_add(conn, j["id"], "../../before photo.jpg", b"picture")
    assert figures() == before and core.home_summary(conn, today=TODAY)["actions"] == home  # still asks for the invoice
    assert conn.execute("SELECT COUNT(*) AS n FROM transactions").fetchone()["n"] == 0


def test_job_files_and_the_backup(conn):
    car = _car(conn, sold=False)
    j = jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "cost": "1", "parts": [{"name": "Clips"}],
                               "time": [{"minutes": 5}]}, JO)
    jobs.file_add(conn, j["id"], "../../a b.jpg", b"one")
    jobs.file_add(conn, j["id"], "a b.jpg", b"two")  # the same name twice keeps both
    with pytest.raises(ValueError):
        jobs.file_add(conn, j["id"], "run.exe", b"no")
    files = jobs.job_get(conn, j["id"])["files"]
    assert [jobs.file_path(conn, f["id"])[0].read_bytes() for f in files] == [b"one", b"two"]
    jobs.check_update(conn, car, "pdi", {"items": {"oil": "ok"}}, JO)
    lead = jobs.lead_create(conn, {"car_id": car, "name": "Ann", "email": "ann@x.test"}, JO)
    jobs.note_create(conn, {"customer_id": lead["customer_id"], "body": "Hi"}, JO)
    jobs.person_update(conn, lead["customer_id"], {"best_time": "Evenings"})
    with zipfile.ZipFile(io.BytesIO(core.backup_zip(conn))) as z:
        assert sum(n.startswith("documents/jobs/") for n in z.namelist()) == 2
        path = conn.files_dir / "check.db"
        path.write_bytes(z.read("vat.db"))
    b = sqlite3.connect(path)
    for t in ("dealer_jobs", "dealer_job_costs", "dealer_job_parts", "dealer_job_time", "dealer_checks", "dealer_leads", "dealer_notes", "dealer_people"):
        assert b.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] == 1, t
    b.close()
    where = jobs.file_path(conn, files[0]["id"])[0]
    jobs.job_delete(conn, j["id"])
    assert not where.exists() and not conn.execute("SELECT 1 FROM files WHERE path LIKE 'documents/jobs/%'").fetchone()


def test_deleting_a_car_takes_its_jobs_but_keeps_the_person(conn):
    car = _car(conn, sold=False)
    j = jobs.job_create(conn, {"car_id": car, "title": "MOT", "kind": "MOT", "cost": "45"}, JO)
    jobs.note_create(conn, {"job_id": j["id"], "body": "x"}, JO)
    jobs.note_create(conn, {"car_id": car, "body": "y"}, JO)
    jobs.check_update(conn, car, "v5c", {"items": {"here": "ok"}}, JO)
    jobs.lead_create(conn, {"car_id": car, "name": "Ann", "phone": "07700900123"}, JO)
    conn.execute("DELETE FROM cars WHERE id = ?", (car,))  # as the stock book does it
    for t in ("dealer_jobs", "dealer_job_costs", "dealer_notes", "dealer_checks"):
        assert conn.execute(f"SELECT COUNT(*) AS n FROM {t}").fetchone()["n"] == 0, t
    [p] = jobs.people(conn)
    assert p["name"] == "Ann" and jobs.person(conn, p["id"])["leads"][0]["car"]["make_model"] == "Ford Focus"


def test_a_job_goes_into_expenses_once(conn):
    car = _car(conn, sold=False)
    j = jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "cost": "180"}, JO)
    with pytest.raises(ValueError):
        jobs.job_update(conn, j["id"], {"txn_id": 999}, JO)
    kind = next(iter(core.EXPENSE_TYPES))
    txn = core.add_expense(conn, TODAY, "Paint", 180, kind, "Cash", None, car, "", False)
    assert jobs.job_update(conn, j["id"], {"txn_id": txn}, JO)["txn_id"] == txn
    with pytest.raises(ValueError, match="already"):
        jobs.job_update(conn, j["id"], {"txn_id": txn}, JO)
    core.delete_expense(conn, txn)
    assert jobs.job_get(conn, j["id"])["txn_id"] is None  # taken out of the books: it can go in again


BOSS = {"name": "Owner", "email": "owner@x.test", "role": "admin"}


def _spend(conn, what, amount, car=None, **more):
    return core.add_expense(conn, TODAY, what, amount, "Prep and repairs", "Cash", None, car, "", **more)


def test_a_cost_or_part_is_linked_to_an_expense(conn):
    car, other = _car(conn, sold=False), _car(conn, "MA11RGN", sold=False)
    mine, general, theirs = _spend(conn, "Paint shop", 180, car), _spend(conn, "Parts order", 84), _spend(conn, "Tyres", 90, other)
    before = [core.car_costs(conn, c) for c in (car, other)]
    j = jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "costs": [{"label": "Paint", "amount": "150", "txn_id": mine}],
                               "parts": [{"name": "Grille", "price": "84"}]}, JO)
    x = j["costs"][0]["expense"]
    assert (x["id"], x["gross"], x["on_car"]) == (mine, "180.00", True) and j["cost"] == "234.00"  # both amounts are kept
    cost, part = j["costs"][0]["id"], j["parts"][0]["id"]
    j = jobs.part_update(conn, j["id"], part, {"txn_id": general}, JO)
    assert j["parts"][0]["expense"]["on_car"] is False and j["parts"][0]["price"] == "84.00"
    assert [core.car_costs(conn, c) for c in (car, other)] == before  # linking alone changes no figures
    for wrong, words in ((theirs, "another car"), (9999, "isn't there"), ("x", "isn't there")):
        with pytest.raises(ValueError, match=words):
            jobs.cost_update(conn, j["id"], cost, {"txn_id": wrong}, BOSS)
    with pytest.raises(ValueError, match="count them twice"):
        jobs.job_update(conn, j["id"], {"txn_id": mine}, BOSS)
    with pytest.raises(ValueError, match="Unlink"):
        jobs.job_update(conn, j["id"], {"car_id": other}, BOSS)
    second = jobs.job_create(conn, {"car_id": car, "title": "More", "kind": "Paint", "costs": [{"amount": "30", "txn_id": mine}]}, JO)
    assert second["costs"][0]["expense"]["id"] == mine  # one bill, two jobs
    with pytest.raises(jobs.Missing):
        jobs.cost_update(conn, second["id"], cost, {"txn_id": None}, JO)  # another job's cost
    core.delete_expense(conn, mine)
    j = jobs.job_get(conn, j["id"])
    assert j["costs"][0]["expense"] is None and j["costs"][0]["amount"] == "150.00"
    j = jobs.part_update(conn, j["id"], part, {"txn_id": None}, JO)
    assert j["parts"][0]["expense"] is None and core.get_expense(conn, general)["gross"] == 84  # unlinked, not deleted
    assert jobs.job_update(conn, j["id"], {"car_id": other}, JO)["car_id"] == other
    j = jobs.job_update(conn, j["id"], {"txn_id": general}, BOSS)
    with pytest.raises(ValueError, match="whole job"):
        jobs.cost_update(conn, j["id"], cost, {"txn_id": general}, BOSS)


def test_only_an_admin_puts_an_expense_on_the_car(conn):
    car = _car(conn, sold=False)
    general = _spend(conn, "Parts order", 84)
    j = jobs.job_create(conn, {"car_id": car, "title": "Paint", "kind": "Paint", "cost": "84"}, JO)
    cost = j["costs"][0]["id"]
    for who in (JO, None):
        with pytest.raises(ValueError, match="admin"):
            jobs.cost_update(conn, j["id"], cost, {"txn_id": general, "on_car": True}, who)
    assert not core.car_costs(conn, car) and jobs.job_get(conn, j["id"])["costs"][0]["expense"] is None
    with pytest.raises(ValueError):  # a mistake further down the form: no job, and the expense stays off the car
        jobs.job_create(conn, {"car_id": car, "title": "x", "kind": "MOT", "costs": [{"amount": "1", "txn_id": general, "on_car": True}],
                               "parts": [{"name": ""}]}, BOSS)
    assert not core.car_costs(conn, car)
    assert jobs.cost_update(conn, j["id"], cost, {"txn_id": general, "on_car": True}, BOSS)["costs"][0]["expense"]["on_car"]
    assert [x["gross"] for x in core.car_costs(conn, car)] == [84]


def test_expenses_offered_for_a_job(conn):
    car, other = _car(conn, sold=False), _car(conn, "MA11RGN", sold=False)
    general, mine = _spend(conn, "Parts order", "1084.50"), _spend(conn, "Paint 100% shop", 180, car)
    _spend(conn, "Tyres", 90, other)
    refund = _spend(conn, "Parts back", 20, car, refund=True)
    bank = core.add_transaction(conn, TODAY, "CARD PARTS LTD", -45, core.UNCATEGORISED)
    core.add_transaction(conn, TODAY, "CUSTOMER", 500, core.UNCATEGORISED)
    core.add_transaction(conn, TODAY, "AUCTION CAR", -5000, core.CAR_PURCHASE)
    found = jobs.expense_choices(conn, car)
    assert [x["id"] for x in found] == [mine, bank, general]
    assert [(x["on_car"], x["used"], x["paid_by"]) for x in found] == [(True, False, "Cash"), (False, False, "Bank"), (False, False, "Cash")]
    assert [x["id"] for x in jobs.expense_choices(conn, car, "parts")] == [bank, general]
    assert [x["id"] for x in jobs.expense_choices(conn, car, "£1,084")] == [general]
    assert jobs.expense_choices(conn, car, "nothing like it") == []
    j = jobs.job_create(conn, {"car_id": car, "title": "Back", "kind": "Paint", "costs": [{"amount": "20", "txn_id": refund}]}, JO)
    assert j["costs"][0]["expense"]["gross"] == "-20.00" and jobs.expense_choices(conn, car)[0]["used"] is False
    jobs.cost_add(conn, j["id"], {"amount": "180", "txn_id": mine}, JO)
    assert jobs.expense_choices(conn, car)[0]["used"] is True


def test_costs_saved_before_links_existed_are_kept(conn):
    j = jobs.job_create(conn, {"car_id": _car(conn, sold=False), "title": "Paint", "kind": "Paint", "cost": "84", "parts": [{"name": "Clips"}]}, JO)
    for t in ("dealer_job_costs", "dealer_job_parts"):
        conn.execute(f"ALTER TABLE {t} DROP COLUMN txn_id")
    jobs.ensure(conn)
    now = jobs.job_get(conn, j["id"])
    assert now["cost"] == "84.00" and now["costs"][0]["expense"] is None and now["parts"][0]["name"] == "Clips"
    with zipfile.ZipFile(io.BytesIO(core.backup_zip(conn))) as z:
        assert "vat.db" in z.namelist()


# ---------------------------------------------------------------- leads and the website

def test_website_reservations_and_enquiries_reach_the_car(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn, createdAt="2026-07-01 10:00")
    _add(conn, "Enquiry", {"id": "e1", "name": "Bob", "email": "bob@x.test", "message": "Still there?", "vehicleId": "v1"})
    page = jobs.car_page(conn, car)
    r = page["reservation"]
    assert (r["name"], r["web_status"], r["amount"], r["source"]) == ("Ann Sample", "pending", 99, "Your website")
    assert r["created_at"] == "2026-07-01T11:00:00"  # the website keeps UTC, the dealer kit shows UK time
    assert [x["name"] for x in page["leads"]] == ["Ann Sample", "Bob"]
    jobs.car_page(conn, car)
    assert conn.execute("SELECT COUNT(*) AS n FROM dealer_leads").fetchone()["n"] == 2  # looking again adds nothing

    jobs.lead_update(conn, r["id"], {"status": "reserved", "collect_at": "2026-12-26T11:00"})
    inbox = {m["id"]: m["status"] for m in wi.messages(conn, show="all")["items"]}
    assert inbox["r1"] == "confirmed"
    bob = page["leads"][1]
    jobs.lead_update(conn, bob["id"], {"status": "closing"})
    assert {m["id"]: m["status"] for m in wi.messages(conn, show="all")["items"]}["e1"] == "viewing"
    assert next(x for x in jobs.car_leads(conn, car) if x["name"] == "Bob")["status"] == "closing"  # not put back to viewing
    jobs.keep_web_leads(conn)
    assert next(x for x in jobs.car_leads(conn, car) if x["name"] == "Bob")["status"] == "closing"

    wi.set_reservation(conn, "r1", "cancelled")  # answered in the Website Inbox instead
    page = jobs.car_page(conn, car)
    assert page["reservation"] is None and next(x for x in page["leads"] if x["name"] == "Ann Sample")["status"] == "lost"


def test_leads_stay_with_a_car_taken_off_the_website(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _add(conn, "Enquiry", {"id": "e1", "name": "Bob", "email": "bob@x.test", "message": "Hi", "vehicleId": "v1"})
    r = conn.execute("SELECT * FROM car_listings WHERE car_id = ?", (car,)).fetchone()
    listings._take_down(conn, r)
    conn.execute("UPDATE car_listings SET published = 0, vehicle_id = NULL WHERE car_id = ?", (car,))
    assert not conn.execute(f'SELECT 1 FROM {wi._t(conn, "Vehicle")}').fetchone()
    assert [x["name"] for x in jobs.car_page(conn, car)["leads"]] == ["Bob"]


def test_a_car_reserved_by_phone_shows_reserved_on_the_website(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    shown = lambda: conn.execute(f'SELECT status::text AS s FROM {wi._t(conn, "Vehicle")}').fetchone()["s"]  # noqa: E731
    a = jobs.lead_create(conn, {"car_id": car, "name": "Ann", "status": "reserved", "source": "Phone"}, JO)
    b = jobs.lead_create(conn, {"car_id": car, "name": "Bob", "status": "reserved", "source": "Phone"}, JO)
    assert shown() == "RESERVED"
    jobs.lead_update(conn, a["id"], {"status": "lost"})
    assert shown() == "RESERVED"  # Bob still has it
    jobs.lead_delete(conn, b["id"])
    assert shown() == "AVAILABLE"


def _full_website(conn):
    """The website columns a listing writes to."""
    conn.execute(f'ALTER TABLE {wi._t(conn, "Vehicle")} ADD brand TEXT, ADD body TEXT, ADD fuel TEXT, ADD gearbox TEXT, ADD year INT, '
                 'ADD mileage INT, ADD monthly INT, ADD description TEXT, ADD featured BOOLEAN, ADD "createdAt" TIMESTAMP')
    conn.execute(f'CREATE TABLE {wi._t(conn, "VehicleImage")} (id TEXT PRIMARY KEY, "vehicleId" TEXT REFERENCES '
                 f'{wi._t(conn, "Vehicle")}(id) ON DELETE CASCADE, url TEXT, alt TEXT, position INT, "createdAt" TIMESTAMP DEFAULT now())')


def test_a_car_reserved_before_it_goes_live_goes_live_reserved(conn):
    car = _car(conn, sold=False)
    full = {"title": "Audi RS6", "brand": "Audi", "year": 2021, "mileage": 31000, "price": 79995,
            "body": "Estate", "fuel": "Petrol", "gearbox": "Automatic", "description": "One owner."}
    shown = lambda: [r["s"] for r in conn.execute(f'SELECT status::text AS s FROM {wi._t(conn, "Vehicle")}')]  # noqa: E731
    _full_website(conn)
    lead = jobs.lead_create(conn, {"car_id": car, "name": "Ann", "status": "reserved", "source": "Phone"}, JO)
    listings.save(conn, car, full)
    listings.publish(conn, car)
    assert shown() == ["RESERVED"]
    listings.unpublish(conn, car)  # taken down and put back up
    listings.publish(conn, car)
    assert shown() == ["RESERVED"]
    vid = conn.execute("SELECT vehicle_id FROM car_listings WHERE car_id = ?", (car,)).fetchone()["vehicle_id"]
    _reserve(conn, vid=vid, name="Bob", email="bob@x.test")
    wi.set_reservation(conn, "r1", "cancelled")
    assert shown() == ["RESERVED"]  # Ann still has it
    jobs.lead_update(conn, lead["id"], {"status": "lost"})
    listings.push(conn, car)
    assert shown() == ["AVAILABLE"]


def test_a_cancelled_website_reservation_stays_cancelled(conn):
    _full_website(conn)
    car = _car(conn, sold=False)
    listings.save(conn, car, {"title": "Audi RS6", "brand": "Audi", "year": 2021, "mileage": 31000, "price": 79995,
                              "body": "Estate", "fuel": "Petrol", "gearbox": "Automatic", "description": "One owner."})
    listings.publish(conn, car)
    shown = lambda: conn.execute(f'SELECT status::text AS s FROM {wi._t(conn, "Vehicle")}').fetchone()["s"]  # noqa: E731
    _reserve(conn, vid=conn.execute("SELECT vehicle_id FROM car_listings").fetchone()["vehicle_id"])
    assert jobs.car_page(conn, car)["reservation"]
    wi.set_reservation(conn, "r1", "cancelled")
    listings.push(conn, car)  # saved again before anyone opens a page that refreshes the leads
    assert shown() == "AVAILABLE"


def test_a_reservation_moved_back_to_viewing_stays_there(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn)
    lead = jobs.car_page(conn, car)["reservation"]
    for status in ("viewing", "closing", "active"):
        jobs.lead_update(conn, lead["id"], {"status": "reserved"})
        jobs.lead_update(conn, lead["id"], {"status": status})
        page = jobs.car_page(conn, car)
        assert page["reservation"] is None and page["leads"][0]["status"] == status
        assert jobs.person(conn, lead["customer_id"])["leads"][0]["status"] == status
        assert conn.execute(f'SELECT status::text AS s FROM {wi._t(conn, "Vehicle")}').fetchone()["s"] == "AVAILABLE"


def test_a_reservation_is_over_once_the_car_is_sold(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn)
    r = jobs.car_page(conn, car)["reservation"]
    jobs.lead_update(conn, r["id"], {"status": "reserved", "collect_at": "2026-12-26T11:00"})
    assert [x["kind"] for x in jobs.person(conn, r["customer_id"])["planned"]] == ["collection"]
    conn.execute("UPDATE cars SET sale_date = '2026-12-02', sale_price = '79995' WHERE id = ?", (car,))
    _invoice(conn, car, name="Ann Sample", email="ann@x.test", phone="", price="79995")
    p = jobs.person(conn, r["customer_id"])
    assert p["deal"]["kind"] == "invoice" and p["planned"] == []
    inv = p["invoices"][0]["id"]
    core.add_payment(conn, inv, TODAY, 79995, "Cash", "")
    p = jobs.person(conn, r["customer_id"])
    assert p["deal"] is None and p["planned"] == [] and p["open_leads"] == 0
    assert (p["leads"][0]["open"], p["leads"][0]["status_label"]) == (False, "Car sold")
    assert jobs.car_page(conn, car)["reservation"] is None and jobs.reserved_cars(conn) == set()
    conn.execute(f'UPDATE {wi._t(conn, "Vehicle")} SET status = \'SOLD\'')
    for status in ("lost", "reserved"):  # tidying up afterwards leaves the website saying sold
        jobs.lead_update(conn, r["id"], {"status": status})
        assert conn.execute(f'SELECT status::text AS s FROM {wi._t(conn, "Vehicle")}').fetchone()["s"] == "SOLD"


def test_messages_already_answered_come_in_closed(conn):
    _add(conn, "Enquiry", {"id": "e1", "name": "Bob", "email": "b@x.test", "message": "Hi", "status": "done"})
    [p] = jobs.people(conn)
    assert p["open_leads"] == 0 and jobs.person(conn, p["id"])["leads"][0]["status"] == "closed"


def test_a_website_lead_cannot_be_deleted(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn)
    with pytest.raises(ValueError, match="lost"):
        jobs.lead_delete(conn, jobs.car_page(conn, car)["reservation"]["id"])


# ---------------------------------------------------------------- customers

def test_one_person_from_invoice_website_and_phone(conn):
    old, car = _car(conn, "OLD1ABC"), _car(conn, "NEW1ABC", sold=False)
    _listed(conn, car)
    _invoice(conn, old, name="Ann Sample", email="ANN@x.test", phone="", price="1000")
    _reserve(conn)
    jobs.lead_create(conn, {"car_id": old, "name": "A Sample", "phone": "+44 7700 900123", "source": "Phone"}, JO)
    _add(conn, "Enquiry", {"id": "e9", "name": "Ann Sample", "email": "other@x.test", "message": "A different Ann"})
    found = jobs.people(conn)
    assert len(found) == 2  # the same name alone doesn't make them one person
    ann = next(p for p in found if p["cars"])
    assert "@" not in ann["id"] and jobs._phone(ann["phone"]) == "07700900123"
    dealer.call_create(conn, {"name": "Ann", "phone": "07700900123", "reason": "Finance", "due_at": "2026-12-10T10:00"})
    done = dealer.call_create(conn, {"name": "Ann", "phone": "07700900123", "reason": "First call", "due_at": "2026-01-10T10:00"})
    dealer.call_update(conn, done["id"], {"done": True})
    conn.execute("UPDATE dealer_calls SET done_at = '2026-01-10T10:00:00' WHERE id = ?", (done["id"],))
    jobs.note_create(conn, {"customer_id": ann["id"], "body": "Wants the second key"}, JO)
    diary = jobs.note_create(conn, {"customer_id": ann["id"], "body": "Test drive", "due_at": "2026-12-09T10:00"}, JO)

    p = jobs.person(conn, ann["id"])
    assert [x["title"] for x in p["planned"]] == ["Test drive", "Finance"]
    titles = [x["title"] for x in p["history"]]
    for t in ("Wants the second key", "Reserved Ford Focus on your website", "First call", "Bought Ford Focus"):
        assert t in titles, t
    assert p["deal"]["owed"] == "1000.00" and len(p["leads"]) == 2
    jobs.note_update(conn, diary["id"], {"done": True}, MAX)
    assert "Test drive" in [x["title"] for x in jobs.person(conn, ann["id"])["history"]]
    with pytest.raises(ValueError):
        jobs.note_update(conn, diary["id"], {"body": "changed"}, MAX)


def test_a_reservation_is_never_counted_as_money_paid(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn)
    [p] = jobs.people(conn)
    deal = jobs.person(conn, p["id"])["deal"]
    assert deal["kind"] == "reservation" and deal["paid"] is None and deal["owed"] is None and deal["price"] == "79995.00"


class _Reply:
    def __init__(self, status, body=None):
        self.status_code, self.body = status, body or {}

    def json(self):
        return self.body


def _person(conn, **more):
    lead = jobs.lead_create(conn, {"name": "Ann Sample", "email": "ann@x.test", "phone": "07700 900123", "source": "Phone", **more}, JO)
    return next(p["id"] for p in jobs.people(conn) if p["name"] == lead["name"])


def test_an_email_is_sent_and_kept(conn, monkeypatch):
    who, sent = _person(conn), []
    monkeypatch.setattr(mailer.requests, "post", lambda url, **k: sent.append((url, k)) or _Reply(200, {"id": "1"}))
    mail = {"how": "email", "subject": " Your\nviewing ", "body": "Hi Ann, see you Friday.", "once": "abc-1", "to": "someone@else.test"}
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setenv("ALERT_FROM", "ACE <hello@ace.test>")
    monkeypatch.setenv("SKH_ALERT_FROM", "SKH <hello@skh.test>")
    with pytest.raises(ValueError, match="set up"):
        jobs.message_send(conn, who, mail, JO)
    monkeypatch.setenv("RESEND_API_KEY", "key-for-tests")
    assert mailer.ready(conn) and jobs.message_send(conn, who, mail, JO)["message"] == "Email sent to ann@x.test."
    (url, k), = sent
    assert url == "https://api.resend.com/emails" and k["headers"]["Idempotency-Key"] == "abc-1"
    assert k["json"]["to"] == ["ann@x.test"] and k["json"]["subject"] == "Your viewing"  # never an address from the page
    assert k["json"]["from"] == ("ACE <hello@ace.test>" if conn.biz.key == "ace" else "SKH <hello@skh.test>")
    assert k["json"].get("reply_to", "") == mailer.reply_to(conn)
    if conn.biz.key == "ace":  # their name, the logo with it, and what they typed shown as typed
        (logo,), html = k["json"]["attachments"], k["json"]["html"]
        assert f'src="cid:{logo["content_id"]}"' in html and "<br>Kind Regards" not in html and "Jo<br><b>Sales Team</b>" in html
        assert k["json"]["text"].startswith("Hi Ann, see you Friday.\n\nKind Regards,\n\nJo\nSales Team\n")
    else:
        assert k["json"]["text"] == "Hi Ann, see you Friday." and "html" not in k["json"]
    x = next(h for h in jobs.person(conn, who)["history"] if h["kind"] == "email")
    assert (x["title"], x["detail"], x["by"], x["to"]) == ("Your viewing", "Hi Ann, see you Friday.", "Jo", "ann@x.test")
    with pytest.raises(ValueError, match="stays"):
        jobs.note_delete(conn, x["id"])
    with pytest.raises(ValueError, match="can't be changed"):
        jobs.note_update(conn, x["id"], {"body": "Something else"}, JO)


def test_an_email_that_did_not_go_is_not_kept(conn, monkeypatch):
    who = _person(conn)
    for k in ("ALERT_FROM", "SKH_ALERT_FROM"):
        monkeypatch.setenv(k, "hello@ace.test")
    monkeypatch.setenv("RESEND_API_KEY", "key-for-tests")

    def offline(*a, **k):
        raise mailer.requests.ConnectionError("no")
    mail = {"how": "email", "subject": "Hello", "body": "Hi"}
    for post, words in ((offline, "Press Send again"), (lambda *a, **k: _Reply(403, {"message": "not verified"}), "sender address"),
                        (lambda *a, **k: _Reply(500), "nothing was sent")):
        monkeypatch.setattr(mailer.requests, "post", post)
        with pytest.raises(ValueError, match=words):
            jobs.message_send(conn, who, mail, JO)
    for wrong in ({**mail, "subject": " "}, {**mail, "body": ""}, {**mail, "how": "pigeon"}):
        with pytest.raises(ValueError):
            jobs.message_send(conn, who, wrong, JO)
    assert not [h for h in jobs.person(conn, who)["history"] if h.get("sent")]


def test_one_business_never_sends_from_the_others_address(conn, monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "key-for-tests")
    mine, other = ("ALERT_FROM", "SKH_ALERT_FROM") if conn.biz.key == "ace" else ("SKH_ALERT_FROM", "ALERT_FROM")
    monkeypatch.delenv(mine, raising=False)
    monkeypatch.setenv(other, "hello@other.test")
    assert not mailer.ready(conn)


def test_a_whatsapp_is_kept_and_can_be_taken_out(conn):
    who = _person(conn)
    jobs.message_send(conn, who, {"how": "whatsapp", "body": "Hi Ann"}, JO)
    jobs.message_send(conn, who, {"how": "email_app", "body": "Hi Ann", "subject": "Hello"}, JO)
    found = {h["kind"]: h for h in jobs.person(conn, who)["history"] if h.get("sent")}
    assert found["whatsapp"]["title"] == "Hi Ann" and found["email"]["sent"] == "email_app"
    jobs.note_delete(conn, found["whatsapp"]["id"])
    assert [h["kind"] for h in jobs.person(conn, who)["history"] if h.get("sent")] == ["email"]
    no_email = _person(conn, name="Bob Sample", email="", phone="07700 900456")
    with pytest.raises(ValueError, match="email address"):
        jobs.message_send(conn, no_email, {"how": "email_app", "body": "Hi", "subject": "x"}, JO)


def test_changing_contact_details_keeps_the_notes(conn):
    car = _car(conn, sold=False)
    lead = jobs.lead_create(conn, {"car_id": car, "name": "Ann", "phone": "07700900123"}, JO)
    jobs.note_create(conn, {"customer_id": lead["customer_id"], "body": "Hello"}, JO)
    p = jobs.person_update(conn, lead["customer_id"], {"email": "ann@x.test", "best_time": "After 17:00"})
    assert p["email"] == "ann@x.test" and p["best_time"] == "After 17:00"
    assert [x["title"] for x in jobs.person(conn, p["id"])["history"] if x["kind"] == "note"] == ["Hello"]
    assert jobs.person(conn, lead["customer_id"])["name"] == "Ann"  # the old address still opens

    b = jobs.lead_create(conn, {"car_id": car, "name": "Bob", "phone": "07700900999"}, JO)
    jobs.note_create(conn, {"customer_id": b["customer_id"], "body": "Hi Bob"}, JO)
    b2 = jobs.lead_update(conn, b["id"], {"phone": "07700900888"})
    assert [x["title"] for x in jobs.person(conn, b2["customer_id"])["history"] if x["kind"] == "note"] == ["Hi Bob"]


# ---------------------------------------------------------------- two businesses

@needs_db
def test_skh_and_ace_never_see_each_others(both):  # noqa: F811
    app, skh, ace, _ = both
    made = {}
    for c, who in ((skh, "skh"), (ace, "ace")):
        assert c.post("/admin/api/cars", json={**CAR, "reg": f"{who.upper()}1"}).status_code < 300
        made[who] = next(x["id"] for x in c.get("/admin/api/cars").json() if x["reg"] == f"{who.upper()}1")
    d = "/admin/api/dealer"
    job = ace.post(f"{d}/jobs", json={"car_id": made["ace"], "title": "Secret job", "kind": "MOT", "cost": "45"}).json()
    ace.post(f"{d}/jobs/{job['id']}/files", files={"files": ("a.jpg", b"x")})
    lead = ace.post(f"{d}/leads", json={"car_id": made["ace"], "name": "Secret Sam", "email": "sam@x.test"}).json()
    ace.post(f"{d}/notes", json={"customer_id": lead["customer_id"], "body": "Secret note"})
    file_id = ace.get(f"{d}/jobs/{job['id']}").json()["files"][0]["id"]
    assert ace.get(f"{d}/jobs/files/{file_id}").content == b"x"
    assert ace.get(f"{d}/cars/{made['ace']}").json()["leads"][0]["name"] == "Secret Sam"
    assert ace.get(f"{d}/people/{lead['customer_id']}").json()["history"][0]["title"] == "Secret note"
    for path in (f"jobs/{job['id']}", f"jobs/files/{file_id}", f"people/{lead['customer_id']}"):
        assert skh.get(f"{d}/{path}").status_code == 404, path
        assert TestClient(app).get(f"{d}/{path}").status_code == 401, path
    assert skh.get(f"{d}/jobs").json()["jobs"] == [] and skh.get(f"{d}/people").json()["people"] == []
    assert skh.patch(f"{d}/jobs/{job['id']}", json={"title": "Mine"}).status_code == 404
    assert skh.get(f"{d}/jobs/count").json() == {"open": 0} and ace.get(f"{d}/jobs/count").json() == {"open": 1}
    assert ace.get("/admin/api/backup.zip").status_code == 200

# ---------------------------------------------------------------- deleting a customer

def _count(conn, table):
    return conn.execute(f"SELECT COUNT(*) AS n FROM {table}").fetchone()["n"]


def test_deleting_a_customer_keeps_the_invoice_and_the_car(conn):
    car = _car(conn, "OLD1ABC")
    inv = _invoice(conn, car, name="Ann Sample", email="ann@x.test", phone="07700 900123", price="1000")
    jobs.lead_create(conn, {"name": "A Sample", "phone": "+44 7700 900123", "source": "Phone"}, JO)
    other = _person(conn, name="Bob Other", email="bob@x.test", phone="07700 900999")
    _add(conn, "Enquiry", {"id": "e1", "name": "Ann Sample", "email": "ann@x.test", "message": "Still for sale?"})
    ann = next(p["id"] for p in jobs.people(conn) if p["cars"])
    jobs.note_create(conn, {"customer_id": ann, "body": "Second key"}, JO)
    jobs.note_create(conn, {"customer_id": other, "body": "Bob's"}, JO)
    jobs.person_update(conn, ann, {"best_time": "Evenings"})
    dealer.call_create(conn, {"name": "Ann", "phone": "07700900123", "due_at": "2026-12-10T10:00"})
    dealer.call_create(conn, {"name": "Bob Other", "due_at": "2026-12-10T10:00"})
    with pytest.raises(ValueError, match="owe"):
        jobs.person_delete(conn, ann)
    core.add_payment(conn, inv, date(2026, 11, 2), 1000)
    books = core.home_summary(conn, today=TODAY)["sold"]

    assert "invoices are kept" in jobs.person_delete(conn, ann)["message"]
    assert [p["name"] for p in jobs.people(conn)] == ["Bob Other"]  # and the website enquiry doesn't bring them back
    assert dealer.customer_list(conn) == [] and dealer.dealer_summary(conn, None, TODAY)["customers"]["count"] == 0
    assert [_count(conn, t) for t in ("dealer_leads", "dealer_notes", "dealer_calls", "dealer_people")] == [1, 1, 1, 0]
    assert [i["id"] for i in core.list_invoices(conn)] == [inv] and core.list_cars(conn)[0]["sale_date"]
    assert core.home_summary(conn, today=TODAY)["sold"] == books
    assert conn.execute("SELECT COUNT(*) AS n FROM dealer_gone").fetchone()["n"] == 2
    for gone in (ann, "0" * 16):
        with pytest.raises(jobs.Missing):
            jobs.person_delete(conn, gone)
    assert [g["label"] for g in jobs.search(conn, "ann sample")["groups"]] == ["Invoices"]

    jobs.lead_create(conn, {"name": "Ann Sample", "email": "ann@x.test", "source": "Phone"}, JO)  # back again
    back = next(p for p in jobs.people(conn) if p["name"] == "Ann Sample")
    assert len(back["invoices"]) == 1 and len(jobs.person(conn, back["id"])["leads"]) == 1
    assert not [h for h in jobs.person(conn, back["id"])["history"] if h["title"] == "Second key"]


def test_a_reserved_car_stops_a_customer_being_deleted(conn):
    car = _car(conn, sold=False)
    _listed(conn, car)
    _reserve(conn)
    [p] = jobs.people(conn)
    with pytest.raises(ValueError, match="reserved"):
        jobs.person_delete(conn, p["id"])
    [x] = jobs.person(conn, p["id"])["leads"]
    jobs.lead_update(conn, x["id"], {"status": "lost"})
    jobs.person_delete(conn, p["id"])
    assert jobs.people(conn) == [] and jobs.car_page(conn, car)["leads"] == []
    wi.set_reservation(conn, "r1", "confirmed")  # taken up again in the Website Inbox
    assert [q["name"] for q in jobs.people(conn)] == ["Ann Sample"] and car in jobs.reserved_cars(conn)


def test_a_deleted_customer_is_back_when_money_is_owed_again(conn):
    inv = _invoice(conn, _car(conn), price="1000")
    pay = core.add_payment(conn, inv, date(2026, 11, 2), 1000)
    [c] = dealer.customer_list(conn)
    jobs.person_delete(conn, c["id"])  # the way SKH's list does it
    assert dealer.customer_list(conn) == [] == jobs.people(conn)
    conn.execute("DELETE FROM invoice_payments WHERE invoice_id = ?", (inv,))
    assert len(dealer.customer_list(conn)) == 1 == len(jobs.people(conn)), pay


def test_two_names_on_one_email_are_deleted_apart_from_the_list(conn):
    for no, reg, name in (("1", "ONE1ABC", "Ann Sample"), ("2", "TWO1ABC", "Al Sample")):
        core.add_payment(conn, _invoice(conn, _car(conn, reg), no, name=name, email="home@x.test", phone="", price="1000"), date(2026, 11, 2), 1000)
    dealer.call_create(conn, {"name": "Ann Sample", "due_at": "2026-12-10T10:00"})
    ann = next(c for c in dealer.customer_list(conn) if c["name"] == "Ann Sample")
    jobs.person_delete(conn, ann["id"])
    assert [c["name"] for c in dealer.customer_list(conn)] == ["Al Sample"]


# ---------------------------------------------------------------- MOT jobs

def _ace(conn, key="ace"):
    conn.biz = replace(conn.biz, key=key)
    return conn


def _mot(conn, car_id, day):
    conn.execute("UPDATE cars SET mot_expiry = ? WHERE id = ?", (day, car_id))
    jobs.keep_mot_jobs(conn, TODAY)
    return [dict(r) for r in conn.execute("SELECT * FROM dealer_jobs WHERE car_id = ? ORDER BY id", (car_id,))]


def test_an_mot_job_is_added_once_and_finished_by_a_new_date(conn):
    _ace(conn)
    car = _car(conn, sold=False)
    assert _mot(conn, car, None) == [] and _mot(conn, car, "2027-01-03") == []  # no date, then 31 days
    (j,) = _mot(conn, car, "2027-01-02")  # 30 days
    assert (j["kind"], j["status"], j["due_on"], j["created_by"]) == ("MOT", "todo", "2027-01-02", jobs.AUTO)
    assert len(_mot(conn, car, "2027-01-02")) == 1 and jobs.mot_jobs(conn, TODAY) == {car: j["id"]}
    (same,) = _mot(conn, car, "2026-12-28")  # a corrected date moves it
    assert same["id"] == j["id"] and same["due_on"] == "2026-12-28"
    jobs.job_update(conn, j["id"], {"due_on": "2026-12-10"}, JO)
    assert _mot(conn, car, "2026-12-29")[0]["due_on"] == "2026-12-10"  # their own due date stays
    (done,) = _mot(conn, car, "2027-12-20")
    assert done["status"] == "done" and "new MOT date" in done["done_by"] and jobs.mot_jobs(conn, TODAY) == {}
    jobs.keep_mot_jobs(conn, date(2027, 12, 1))  # next year's
    assert conn.execute("SELECT COUNT(*) AS n FROM dealer_jobs").fetchone()["n"] == 2


def test_an_mot_job_deleted_or_done_stays_that_way(conn):
    _ace(conn)
    car, other = _car(conn, sold=False), _car(conn, reg="CD34EFG", sold=False)
    (j,) = _mot(conn, car, "2026-11-01")  # already ran out
    jobs.job_delete(conn, j["id"])
    assert _mot(conn, car, "2026-11-01") == []
    (j,) = _mot(conn, other, "2026-12-20")
    jobs.job_update(conn, j["id"], {"status": "done"}, JO)
    (j,) = _mot(conn, other, "2026-12-20")
    assert j["status"] == "done" and j["done_by"] == "Jo"
    assert _mot(conn, other, "2027-12-20")[0]["done_by"] == "Jo"


def test_mot_jobs_leave_your_own_job_and_sold_cars_alone(conn):
    _ace(conn)
    mine, sold = _car(conn, sold=False), _car(conn, reg="CD34EFG")
    j = jobs.job_create(conn, {"car_id": mine, "title": "MOT at Smith's", "kind": "MOT"}, JO)
    assert [x["id"] for x in _mot(conn, mine, "2026-12-20")] == [j["id"]] and jobs.mot_jobs(conn, TODAY) == {mine: j["id"]}
    assert _mot(conn, mine, "2027-12-20")[0]["status"] == "todo"
    assert _mot(conn, sold, "2026-12-20") == []
    going = _car(conn, reg="EF56GHJ", sold=False)
    assert _mot(conn, going, "2026-12-20")[0]["status"] == "todo"
    core.record_sale(conn, going, date(2026, 12, 2), 7000)
    (j,) = _mot(conn, going, "2026-12-20")
    assert j["status"] == "done" and "sold" in j["done_by"]


def test_mot_jobs_are_ace_only_and_show_on_the_reminders(conn):
    car = _car(conn, sold=False, mot="2026-10-01")
    sold = _car(conn, reg="CD34EFG", mot="2026-10-01")
    _ace(conn, "skh")
    assert _mot(conn, car, "2026-10-01") == [] and jobs.mot_jobs(conn, TODAY) == {}
    _ace(conn)
    of = jobs.mot_jobs(conn, TODAY)
    (m,) = dealer.mot_list(conn, 60, TODAY, of)  # long expired: unsold cars stay, sold ones go
    assert m["car_id"] == car != sold and m["job_id"] == of[car] and m["days"] == -63
    s = dealer.dealer_summary(conn, None, TODAY, of)["mots"]
    assert (s["due"], s["not_reminded"], s["on_jobs"], [x["car_id"] for x in s["stock"]]) == (1, 0, 1, [car])


def test_two_pages_loading_at_once_add_one_mot_job(conn):
    _ace(conn)
    car = _car(conn, sold=False, mot="2026-12-20")
    two = [conn.clone() for _ in range(3)]
    try:
        for c in two:
            c.biz = conn.biz
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda c: jobs.keep_mot_jobs(c, TODAY), two))
    finally:
        for c in two:
            c.close()
    assert conn.execute("SELECT COUNT(*) AS n FROM dealer_jobs WHERE car_id = ?", (car,)).fetchone()["n"] == 1
