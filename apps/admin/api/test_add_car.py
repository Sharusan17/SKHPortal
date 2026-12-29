"""Tests for adding a car with its auction fee in one go (the Add a car form).

Run from apps/admin/api with: python -m pytest test_add_car.py -q
They need DEALER_TEST_DATABASE_URL (see test_dealer.py); without it they skip.
"""
import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

import core
import server
import site_info as site
from test_dealer import _db_url

Q1 = core.Quarter(date(2026, 1, 1), date(2026, 3, 31))
CAR = {"reg": "ab12 cde", "make_model": "VW Golf", "scheme": "Margin", "purchase_date": "2026-01-10", "purchase_price": 5000}


@pytest.fixture
def books():
    biz = site.Business(9, "ace", "Test Motors", f"addcar_test_{uuid.uuid4().hex[:10]}", "addcar_site")
    api = TestClient(server.create_app(_db_url(), None, biz))
    conn = core.connect(_db_url(), biz=biz)
    core.save_business(conn, {"company_name": "Test Motors Ltd", "stagger": "MAR", "uses_margin_scheme": 1,
                              "accounting_scheme": core.ACCOUNTING_SCHEMES[0], "vrn": "123456789"})  # made up
    yield api, conn
    conn.executescript(f'DROP SCHEMA "{biz.admin_schema}" CASCADE')
    conn.close()


def _boxes(conn):
    b = core.calculate_return(conn, Q1).boxes
    return b[4], b[7]


def test_fee_is_saved_with_the_car_and_its_vat_is_reclaimed(books):
    api, conn = books
    res = api.post("/api/cars", json={**CAR, "buyer_fee": 240, "buyer_fee_vat": 40})
    assert res.status_code == 200
    (c,) = core.list_cars(conn)
    assert (c["id"], c["reg"], c["buyer_fee"], c["buyer_fee_vat"]) == (res.json()["id"], "AB12 CDE", 240, 40)
    assert _boxes(conn) == (40, 5200)


def test_fee_without_vat_reclaims_nothing(books):
    api, conn = books
    assert api.post("/api/cars", json={**CAR, "buyer_fee": 240, "buyer_fee_vat": 0}).status_code == 200
    assert _boxes(conn) == (0, 5240)


def test_no_fee_works_as_before(books):
    api, conn = books
    assert api.post("/api/cars", json=CAR).status_code == 200
    assert not core.list_cars(conn)[0]["buyer_fee"] and _boxes(conn) == (0, 5000)


@pytest.mark.parametrize("fee", [{"buyer_fee": 100, "buyer_fee_vat": 120}, {"buyer_fee": -5}, {"buyer_fee_vat": 5}])
def test_a_wrong_fee_adds_no_car(books, fee):
    api, conn = books
    assert api.post("/api/cars", json={**CAR, **fee}).status_code == 400
    assert core.list_cars(conn) == []


def test_the_free_lookup_gives_the_website_details_too(books, monkeypatch):
    api, _ = books
    monkeypatch.setattr(server.lookups, "vehicle_lookup", lambda reg: {"reg": reg, "fuel": "Diesel", "engine_cc": 1995})
    r = api.get("/api/vehicle-lookup?reg=AB12CDE").json()
    assert (r["fuel"], r["listing"]) == ("Diesel", {"fuel": "Diesel", "engine_cc": 1995})
