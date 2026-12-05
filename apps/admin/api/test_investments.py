"""Tests for investments.py. Run from apps/admin/api with: python -m pytest test_investments.py -q

The database tests need a PostgreSQL that may be used for tests only, given as
DEALER_TEST_DATABASE_URL (the same variable test_dealer.py uses). Each test works in its own
throwaway schema, which is dropped after. Without that variable (or without a reachable server)
those tests are skipped; the rest run anywhere.
"""
import os
import socket
import uuid
from datetime import date
from decimal import Decimal
from urllib.parse import urlparse

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import core
import investments
import users


# ---------------------------------------------------------------- pure logic

def test_share_parses_to_four_places():
    assert investments._share(0) == 0
    assert investments._share(1) == 1
    assert investments._share("0.6") == Decimal("0.6000")
    assert str(investments._share("0.6")) == "0.6000"
    assert str(investments._share(" 0.25 ")) == "0.2500"


@pytest.mark.parametrize("raw", [-0.1, 1.5, "abc", True, False, "", "   ", None, "NaN", "Infinity"])
def test_share_rejects_bad_values(raw):
    with pytest.raises(ValueError):
        investments._share(raw)


def test_default_share_is_half():
    assert investments.DEFAULT_SHARE == Decimal("0.5")


@pytest.mark.parametrize("raw, expected", [
    ("SMITH, John Paul", "John Smith"),
    ("O'BRIEN, Mary", "Mary O'Brien"),
    ("Jane Doe", "Jane Doe"),
    ("  BLOGGS ,  Fred  ", "Fred Bloggs"),
])
def test_nice_name(raw, expected):
    assert investments._nice(raw) == expected


def test_slot_and_amount_validation():
    assert investments._slot(0) == 0 and investments._slot(1) == 1
    for bad in (2, True, "0", None):
        with pytest.raises(ValueError):
            investments._slot(bad)
    assert investments._amount("1840") == "1840.00"
    for bad in ("0", "-5", "abc", "", None, "NaN"):
        with pytest.raises(ValueError):
            investments._amount(bad)


def test_fmt_pence_text():
    assert investments._fmt(Decimal("1.005")) == "1.01"
    assert investments._fmt(Decimal("920")) == "920.00"
    assert investments._fmt(None) is None


def test_totals_pure_unsold_and_sold_and_costs():
    cars = [
        {"share_a": "0.6", "money_in": "5000.00", "profit": None},             # unsold: in cars
        {"share_a": "0.5", "money_in": "5060.00", "profit": "1000.00"},        # sold
    ]
    costs = [{"share_a": "0.5", "amount": "1840", "paid_by": 0}]
    t = investments.totals(cars, costs)
    assert t[0]["in_cars"] == "3000.00"
    assert t[1]["in_cars"] == "2000.00"
    assert t[0]["back"] == "3030.00" and t[1]["back"] == "3030.00"
    assert t[0]["cost_share"] == "920.00" and t[1]["cost_share"] == "920.00"
    assert t[0]["cost_paid"] == "1840.00" and t[1]["cost_paid"] == "0.00"
    assert t[0]["total"] == str(Decimal("3030.00") + Decimal("1840") - Decimal("920"))
    assert t[1]["total"] == str(Decimal("3030.00") - Decimal("920"))


def test_routes_are_declared_with_their_paths():
    app = FastAPI()

    def fake_db():
        yield None

    investments.register(app, fake_db)
    paths = app.openapi()["paths"]
    for path in ["/api/investments", "/api/investments/summary", "/api/investments/cars/{car_id}",
                 "/api/investments/costs", "/api/investments/costs/{cost_id}", "/api/investments/directors"]:
        assert path in paths, path
    assert "put" in paths["/api/investments/cars/{car_id}"]
    assert "delete" in paths["/api/investments/costs/{cost_id}"]
    assert "put" in paths["/api/investments/directors"]


def test_users_cannot_reach_investments_but_admin_can():
    admin = {"role": "admin"}
    user = {"role": "user"}
    perms = {k: True for k in users.PERMISSIONS}
    assert users.decide(admin, "GET", "/api/investments", perms) == ("allow", "")
    assert users.decide(admin, "PUT", "/api/investments/cars/3", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/investments", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/cars/3", perms)[0] == "deny"
    assert users.decide(user, "POST", "/api/investments/costs", perms)[0] == "deny"
    assert users.decide(user, "DELETE", "/api/investments/costs/1", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/directors", perms)[0] == "deny"


# ---------------------------------------------------------------- database

def _db_url():
    url = os.environ.get("DEALER_TEST_DATABASE_URL")
    if not url:
        pytest.skip("DEALER_TEST_DATABASE_URL is not set")
    parts = urlparse(url)
    try:
        socket.create_connection((parts.hostname, parts.port or 5432), timeout=2).close()
    except OSError:
        pytest.skip("the test database isn't reachable")
    return url


@pytest.fixture
def conn(tmp_path):
    schema = f"investments_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    investments.ensure(c)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


@pytest.fixture
def client(conn):
    app = FastAPI()

    def db():
        yield conn

    investments.register(app, db)
    return TestClient(app)


def _sold_margin_car(conn):
    """Bought for 5000, sold for 7000, with a 60.00 valet linked to it."""
    car_id = core.add_car(conn, "AB12CDE", "Ford Focus", purchase_date=date(2026, 1, 5), purchase_price=5000)
    core.record_sale(conn, car_id, date(2026, 2, 20), 7000)
    tid = core.add_transaction(conn, date(2026, 2, 1), "Valet", "-60.00", core.EXPENSE_NO_VAT)
    conn.execute("UPDATE transactions SET car_id = ? WHERE id = ?", (car_id, tid))
    return car_id


def _profit_of(conn, car_id):
    return next(c for c in core.car_overview(conn, date(2026, 12, 3)) if c["id"] == car_id)["profit"]


def _row(conn, car_id):
    return next(r for r in investments.car_rows(conn, core.car_overview(conn, date(2026, 12, 3)))
                if r["car_id"] == car_id)


def test_sold_car_lines_and_money_in(conn):
    car_id = _sold_margin_car(conn)
    row = _row(conn, car_id)
    labels = [(x["label"], x["amount"]) for x in row["lines"]]
    assert labels == [("Buy price", "5000.00"), ("Valet", "60.00")]
    assert row["money_in"] == "5060.00"
    assert row["sold"] is True and row["complete"] is True
    assert row["profit"] == str(core.pence(Decimal(_profit_of(conn, car_id))))
    assert row["share_a"] == "0.5" and row["split_set"] is False


def test_set_split_and_sold_car_totals(conn):
    car_id = _sold_margin_car(conn)
    assert investments.set_split(conn, car_id, {"share_a": "0.6"}) == {"car_id": car_id, "share_a": "0.6000"}
    row = _row(conn, car_id)
    assert row["share_a"] == "0.6000" and row["split_set"] is True

    profit = Decimal(row["profit"])  # the pence figure the Investments page works from
    money_in = Decimal("5060")
    t = investments.totals([row], [])
    assert t[0]["back"] == str(core.pence((money_in + profit) * Decimal("0.6")))
    assert t[1]["back"] == str(core.pence((money_in + profit) * Decimal("0.4")))
    assert t[0]["profit"] == str(core.pence(profit * Decimal("0.6")))
    assert t[1]["profit"] == str(core.pence(profit * Decimal("0.4")))
    assert t[0]["in_cars"] == "0.00" and t[0]["cars"] == 1 and t[1]["cars"] == 1
    assert t[0]["total"] == t[0]["back"]


def test_unsold_car_counts_as_money_in_cars(conn):
    car_id = core.add_car(conn, "FG34HIJ", "VW Golf", purchase_date=date(2026, 3, 1), purchase_price=3000)
    investments.set_split(conn, car_id, {"share_a": 0.6})
    t = investments.overview(conn)["totals"]
    assert t[0]["in_cars"] == "1800.00"
    assert t[1]["in_cars"] == "1200.00"
    assert t[0]["back"] == "0.00" and t[0]["profit"] == "0.00"


def test_set_split_missing_car_raises(conn):
    with pytest.raises(investments.Missing):
        investments.set_split(conn, 999999, {"share_a": "0.5"})


def test_set_split_bad_value_raises(conn):
    car_id = core.add_car(conn, "KL56MNO", "Audi A3", purchase_price=1000)
    with pytest.raises(ValueError):
        investments.set_split(conn, car_id, {"share_a": "1.5"})
    assert _row(conn, car_id)["share_a"] == "0.5"  # unchanged, still the default


def test_shared_cost_create_totals_and_delete(conn):
    cost = investments.cost_create(conn, {"what": "Insurance", "amount": "1840", "share_a": 0.5, "paid_by": 0,
                                          "cost_date": "2026-02-01"})
    assert cost["amount"] == "1840.00" and cost["paid_by"] == 0 and cost["cost_date"] == "2026-02-01"
    t = investments.overview(conn)["totals"]
    assert t[0]["cost_share"] == "920.00" and t[1]["cost_share"] == "920.00"
    assert t[0]["cost_paid"] == "1840.00" and t[1]["cost_paid"] == "0.00"
    assert t[0]["total"] == "920.00"    # 0 back + 1840 paid - 920 share
    assert t[1]["total"] == "-920.00"   # 0 back + 0 paid - 920 share
    assert [c["id"] for c in investments.cost_list(conn)] == [cost["id"]]

    assert investments.cost_delete(conn, cost["id"]) == {"message": "Deleted."}
    with pytest.raises(investments.Missing):
        investments.cost_delete(conn, cost["id"])


@pytest.mark.parametrize("data", [
    {"what": "Ads", "amount": "abc"},
    {"what": "Ads", "amount": "0"},
    {"what": "Ads", "amount": "-5"},
    {"what": "   ", "amount": "10"},
    {"what": "Ads", "amount": "10", "paid_by": 2},
    {"what": "Ads", "amount": "10", "cost_date": "not a date"},
])
def test_shared_cost_rejects_bad_input(conn, data):
    with pytest.raises(ValueError):
        investments.cost_create(conn, data)
    assert investments.cost_list(conn) == []


def test_directors_defaults_and_save(conn):
    assert investments.directors(conn) == ["Director 1", "Director 2"]
    assert investments.set_directors(conn, {"names": ["Ann Lee", "Bob Ray"]}) == ["Ann Lee", "Bob Ray"]
    assert investments.directors(conn) == ["Ann Lee", "Bob Ray"]
    with pytest.raises(ValueError):
        investments.set_directors(conn, {"names": ["Only one"]})
    with pytest.raises(ValueError):
        investments.set_directors(conn, {"names": ["a", "b", "c"]})
    with pytest.raises(ValueError):
        investments.set_directors(conn, {"names": ["Ann", "  "]})
    assert investments.directors(conn) == ["Ann Lee", "Bob Ray"]


def test_http_round_trip_and_errors(conn, client):
    car_id = _sold_margin_car(conn)
    assert client.get("/api/investments").status_code == 200
    assert client.get("/api/investments").json()["cars"][0]["car_id"] == car_id
    res = client.put(f"/api/investments/cars/{car_id}", json={"share_a": "0.6"})
    assert res.status_code == 200 and res.json()["share_a"] == "0.6000"
    assert client.put("/api/investments/cars/999999", json={"share_a": "0.5"}).status_code == 404
    assert client.put(f"/api/investments/cars/{car_id}", json={"share_a": "2"}).status_code == 400

    res = client.post("/api/investments/costs", json={"what": "Insurance", "amount": "100"})
    assert res.status_code == 200
    cost_id = res.json()["id"]
    assert client.post("/api/investments/costs", json={"what": "", "amount": "100"}).status_code == 400
    assert client.delete(f"/api/investments/costs/{cost_id}").status_code == 200
    assert client.delete(f"/api/investments/costs/{cost_id}").status_code == 404

    assert client.put("/api/investments/directors", json={"names": ["A B", "C D"]}).json() == {
        "directors": ["A B", "C D"]}
    assert client.put("/api/investments/directors", json={"names": ["A"]}).status_code == 400
    assert client.get("/api/investments/summary").json()["unset"] == 0
