"""MOTs, services and road tax for a car's age, and what's missing. See test_dealer.py for the test database."""
import json
from datetime import date

import pytest

import car_history as ch
import core
import dealer
import jobs
import service_invoices as si
import business_profiles as bp
import test_dealer
from test_site_info import both, clean_env, db, env, needs_db  # noqa: F401 (fixtures)
from test_web_inbox import conn as inbox_conn  # noqa: F401

TODAY = date(2026, 12, 28)
PDF = ("record.pdf", b"%PDF-1.4 made up")


def _car(conn, reg="AB12 CDE"):
    return test_dealer._car(conn, reg, sold=False)


@pytest.fixture
def conn(inbox_conn):  # noqa: F811
    dealer.ensure(inbox_conn)
    jobs.ensure(inbox_conn)
    bp.ensure(inbox_conn)
    si.ensure(inbox_conn)
    for _ in range(2):  # safe on every start
        ch.ensure(inbox_conn)
    return inbox_conn


def _set(conn, car_id, **vals):
    for k, v in vals.items():
        conn.execute(f"UPDATE cars SET {k} = ? WHERE id = ?", (v, car_id))


def _states(h, kind):
    return {r["year"]: r["state"] for r in h[kind]}


def _inv(conn, car_id, kind="service", **more):
    return si.create(conn, {"kind": kind, "customer_name": "Ann Sample", "car_id": car_id,
                            "items": [{"desc": "Work", "price": "100", "vat": False}], **more})


@needs_db
def test_a_2022_car_needs_mots_from_2025_and_services_from_2023(conn):
    car = _car(conn)
    _set(conn, car, first_reg="2022-03-10")
    h = ch.get(conn, car, TODAY)
    assert _states(h, "mot") == {2026: "missing", 2025: "missing"}
    assert _states(h, "service") == {y: "missing" for y in (2026, 2025, 2024, 2023)}
    assert h["missing"] == 7  # and the road tax


@needs_db
def test_a_car_under_three_needs_no_mot_and_this_year_waits_for_its_date(conn):
    car = _car(conn)
    _set(conn, car, first_reg="2025-12-30")
    h = ch.get(conn, car, TODAY)
    assert h["mot"] == [] and _states(h, "service") == {2026: "later"}
    _set(conn, car, first_reg="2023-12-30")
    assert _states(ch.get(conn, car, TODAY), "mot") == {2026: "later"}


@needs_db
def test_the_mot_history_ticks_the_years_it_passed(conn):
    car = _car(conn)
    _set(conn, car, first_reg="2020-02-29", mot_expiry="2027-01-05", mileage_history=json.dumps([
        {"date": "2023-02-20", "result": "PASSED", "miles": 1}, {"date": "2024-02-20", "result": "FAILED", "miles": 2},
        {"date": "2025-01-06", "result": "PASSED", "miles": 3, "expiry": "2026-01-05"}]))
    h = ch.get(conn, car, TODAY)
    assert _states(h, "mot") == {2026: "ok", 2025: "ok", 2024: "missing", 2023: "ok"}
    assert "from the MOT history" in h["mot"][1]["text"]


@needs_db
def test_files_and_no_record_deal_with_a_year(conn, tmp_path):
    car = _car(conn)
    _set(conn, car, first_reg="2023-01-10")
    h = ch.add_files(conn, car, "service", 2024, [PDF], TODAY)
    assert _states(h, "service")[2024] == "ok" and h["service"][2]["documents"][0]["filename"] == "record.pdf"
    h = ch.mark(conn, car, "service", [2025, 2026], True, TODAY)
    assert _states(h, "service") == {2026: "none", 2025: "none", 2024: "ok"}
    assert _states(ch.mark(conn, car, "service", [2026], False, TODAY), "service")[2026] == "missing"
    for bad in (lambda: ch.add_files(conn, car, "service", 2027, [PDF], TODAY),
                lambda: ch.add_files(conn, car, "wash", 2024, [PDF], TODAY),
                lambda: ch.add_files(conn, car, "mot", 2026, [("x.exe", b"1")], TODAY),
                lambda: ch.mark(conn, car, "mot", [], True, TODAY)):
        with pytest.raises(ValueError):
            bad()
    core.delete_car_document(conn, h["service"][2]["documents"][0]["id"])
    assert _states(ch.get(conn, car, TODAY), "service")[2024] == "missing"


@needs_db
def test_these_files_are_not_the_purchase_invoice(conn):
    car = _car(conn)
    _set(conn, car, first_reg="2023-01-10")
    ch.add_files(conn, car, "service", 2024, [PDF], TODAY)
    ch.add_files(conn, car, "mot", 2026, [PDF], TODAY)
    assert next(c for c in core.car_overview(conn) if c["id"] == car)["documents"] == 0
    core.add_car_document(conn, car, "Purchase invoice", "bill.pdf", b"%PDF")
    assert next(c for c in core.car_overview(conn) if c["id"] == car)["documents"] == 1


@needs_db
def test_road_tax_is_a_date_or_not_taxed(conn):
    car = _car(conn)
    assert ch.get(conn, car, TODAY)["tax"]["state"] == "missing"
    assert ch.set_tax(conn, car, {"due": "2027-03-01"}, TODAY)["tax"] == {"due": "2027-03-01", "state": "ok"}
    assert ch.set_tax(conn, car, {"due": "2026-12-01"}, TODAY)["tax"]["state"] == "expired"
    assert ch.get(conn, car, TODAY)["missing"] == 1  # out of date still needs doing
    assert ch.set_tax(conn, car, {"none": True}, TODAY)["tax"]["state"] == "none"
    assert ch.set_tax(conn, car, {"none": False}, TODAY)["tax"]["state"] == "missing"
    for bad in ({}, {"due": "soon"}):
        with pytest.raises(ValueError):
            ch.set_tax(conn, car, bad, TODAY)


@needs_db
def test_a_reg_check_without_road_tax_keeps_the_typed_date(conn):
    car = _car(conn)
    ch.set_tax(conn, car, {"due": "2027-03-01"}, TODAY)
    core.apply_vehicle_check(conn, car, {"tax_status": "", "tax_due": None})
    assert ch.get(conn, car, TODAY)["tax"]["due"] == "2027-03-01"
    ch.set_tax(conn, car, {"none": True}, TODAY)
    core.apply_vehicle_check(conn, car, {"tax_status": "Taxed", "tax_due": "2027-06-01"})
    assert ch.get(conn, car, TODAY)["tax"] == {"due": "2027-06-01", "state": "ok"}
    core.apply_vehicle_check(conn, car, {"tax_status": "SORN", "tax_due": None})
    assert ch.get(conn, car, TODAY)["tax"] == {"due": None, "state": "none"}  # still marked not taxed


@needs_db
def test_an_invoice_counts_for_the_year_it_was_made_only_and_never_as_an_mot(conn):
    car, this_year = _car(conn), dealer._today().year
    _set(conn, car, first_reg=f"{this_year - 4}-01-01")
    inv = _inv(conn, car, invoice_date=f"{this_year - 1}-05-01")  # typed as last year
    mot = _inv(conn, car, "mot")
    h = ch.get(conn, car)
    assert _states(h, "service")[this_year] == "ok" and _states(h, "service")[this_year - 1] == "missing"
    assert _states(h, "mot")[this_year] == "missing" and h["mot"][0]["invoices"][0]["invoice_no"] == mot["invoice_no"]
    assert si.update(conn, inv["id"], {"notes": "Changed"})["car_id"] == car
    si.void(conn, inv["id"])
    assert _states(ch.get(conn, car), "service")[this_year] == "missing"
    assert _inv(conn, 99999)["car_id"] is None


@needs_db
def test_the_jobs_page_lists_unsold_cars_with_gaps(conn):
    a, b, c = _car(conn, "AA11 AAA"), _car(conn, "BB11 BBB"), _car(conn, "CC11 CCC")
    _set(conn, a, first_reg="2026-06-01", tax_due="2027-05-01")
    _set(conn, c, sale_date="2026-12-01")
    assert [x["id"] for x in ch.missing_cars(conn, TODAY)] == [b]  # b has no first registered date


@needs_db
def test_the_routes_work_and_the_businesses_stay_apart(both):  # noqa: F811
    _, skh, ace, _ = both
    car = ace.post("/admin/api/cars", json={"reg": "AB12 CDE", "make_model": "Ford Focus", "scheme": "Margin",
                   "purchase_date": "2026-01-05", "purchase_price": 5000, "first_reg": "2022-03-10"}).json()["id"]
    at = f"/admin/api/dealer/history/{car}"
    r = ace.post(f"{at}/service/2024", files=[("files", PDF)])
    assert r.status_code == 200 and _states(r.json(), "service")[2024] == "ok", r.text
    assert _states(ace.post(f"{at}/mot/none", json={"years": [2025]}).json(), "mot")[2025] == "none"
    assert ace.post(f"{at}/tax", json={"due": "2030-01-01"}).json()["tax"]["state"] == "ok"
    assert ace.post(f"{at}/mot/none", json={}).status_code == 400
    assert skh.get(at).status_code == 404
    todo = ace.get("/admin/api/dealer/jobs").json()["todo"]["history"]
    assert todo["count"] == 1 and todo["cars"][0]["id"] == car
