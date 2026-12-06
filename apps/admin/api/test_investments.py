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


def test_fmt_pence_text():
    assert investments._fmt(Decimal("1.005")) == "1.01"
    assert investments._fmt(Decimal("920")) == "920.00"
    assert investments._fmt(None) is None


def test_totals_pure_cars_and_business_expenses():
    cars = [
        {"share_a": "0.6", "paid": "5000.00", "cost": "5000.00", "profit": None},   # unsold: in cars
        {"share_a": "0.5", "paid": "5072.00", "cost": "5060.00", "profit": "1000.00"},  # sold
    ]
    expenses = [{"share_a": "0.6", "cost": "100.00"}]
    t = investments.totals(cars, expenses)
    assert t[0]["in_cars"] == "3000.00" and t[1]["in_cars"] == "2000.00"
    assert t[0]["back"] == "3030.00" and t[1]["back"] == "3030.00"
    assert t[0]["profit"] == "500.00" and t[1]["profit"] == "500.00"
    assert t[0]["expenses"] == "60.00" and t[1]["expenses"] == "40.00"
    assert t[0]["made"] == "440.00" and t[1]["made"] == "460.00"
    assert t[0]["cars"] == 2 and t[1]["cars"] == 2


def test_left_over_is_capital_plus_made_less_in_cars():
    tot = [{"made": "440.00", "in_cars": "3000.00"}, {"made": "460.00", "in_cars": "2000.00"}]
    cap = [{"total": "10000.00"}, {"total": "5000.00"}]
    out = investments.left_over(tot, cap)
    assert out["left"] == ["7440.00", "3460.00"]
    assert out["in_bank"] == "10900.00"


@pytest.mark.parametrize("raw,expected", [("25000", "25000.00"), ("£1,250.5", "1250.50"), ("", "0.00"), (None, "0.00")])
def test_capital_amount_parses(raw, expected):
    assert str(investments._amount(raw)) == expected


@pytest.mark.parametrize("raw", ["-5", "abc", "1e12"])
def test_capital_amount_rejects_bad_values(raw):
    with pytest.raises(ValueError):
        investments._amount(raw)


def test_routes_are_declared_with_their_paths():
    app = FastAPI()

    def fake_db():
        yield None

    investments.register(app, fake_db)
    paths = app.openapi()["paths"]
    for path in ["/api/investments", "/api/investments/summary", "/api/investments/cars/{car_id}",
                 "/api/investments/expenses/{txn_id}", "/api/investments/directors",
                 "/api/investments/capital", "/api/investments/capital-txns", "/api/investments/capital-txns/{txn_id}"]:
        assert path in paths, path
    assert "put" in paths["/api/investments/cars/{car_id}"]
    assert "put" in paths["/api/investments/expenses/{txn_id}"]
    assert "p" in {x["name"] for x in paths["/api/investments"]["get"]["parameters"]}
    assert "put" in paths["/api/investments/directors"]


def test_users_cannot_reach_investments_but_admin_can():
    admin = {"role": "admin"}
    user = {"role": "user"}
    perms = {k: True for k in users.PERMISSIONS}
    assert users.decide(admin, "GET", "/api/investments", perms) == ("allow", "")
    assert users.decide(admin, "PUT", "/api/investments/cars/3", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/investments", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/cars/3", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/expenses/1", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/directors", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/capital", perms)[0] == "deny"
    assert users.decide(user, "GET", "/api/investments/capital-txns", perms)[0] == "deny"
    assert users.decide(user, "PUT", "/api/investments/capital-txns/4", perms)[0] == "deny"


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


def test_sold_car_lines_paid_vat_back_and_profit(conn):
    car_id = _sold_margin_car(conn)
    row = _row(conn, car_id)
    assert [(x["label"], x["paid"], x["vat"]) for x in row["lines"]] == [
        ("Buy price", "5000.00", "0.00"), ("Valet", "60.00", "0.00")]
    assert row["paid"] == "5060.00" and row["vat_back"] == "0.00" and row["cost"] == "5060.00"
    assert row["sold"] is True and row["complete"] is True
    assert row["profit"] == str(core.pence(Decimal(_profit_of(conn, car_id))))
    assert row["share_a"] == "0.5" and row["split_set"] is False


def test_vat_on_a_car_cost_comes_back_to_the_car(conn):
    """A cost with VAT: paid includes it, vat_back returns it, and paid - vat_back matches the
    cost the car's profit uses (bought_for + costs_net)."""
    car_id = _sold_margin_car(conn)
    tid = core.add_transaction(conn, date(2026, 2, 2), "Tyres", "-120.00", core.EXPENSE_VAT, vat="20.00")
    conn.execute("UPDATE transactions SET car_id = ? WHERE id = ?", (car_id, tid))
    car = next(c for c in core.car_overview(conn, date(2026, 12, 3)) if c["id"] == car_id)
    row = _row(conn, car_id)
    assert Decimal(row["paid"]) == Decimal("5180.00")
    assert Decimal(row["cost"]) == core.pence(car["bought_for"] + car["costs_net"])
    assert Decimal(row["paid"]) - Decimal(row["vat_back"]) == Decimal(row["cost"])


def test_set_split_and_sold_car_totals(conn):
    car_id = _sold_margin_car(conn)
    assert investments.set_split(conn, car_id, {"share_a": "0.6"}) == {"car_id": car_id, "share_a": "0.6000"}
    row = _row(conn, car_id)
    assert row["share_a"] == "0.6000" and row["split_set"] is True
    profit, cost = Decimal(row["profit"]), Decimal(row["cost"])
    t = investments.totals([row], [])
    assert t[0]["back"] == str(core.pence((cost + profit) * Decimal("0.6")))
    assert t[1]["back"] == str(core.pence((cost + profit) * Decimal("0.4")))
    assert t[0]["profit"] == str(core.pence(profit * Decimal("0.6")))
    assert t[0]["made"] == t[0]["profit"] and t[0]["in_cars"] == "0.00"


def test_unsold_car_counts_as_money_in_cars(conn):
    car_id = core.add_car(conn, "FG34HIJ", "VW Golf", purchase_date=date(2026, 3, 1), purchase_price=3000)
    investments.set_split(conn, car_id, {"share_a": 0.6})
    t = investments.overview(conn)["totals"]
    assert t[0]["in_cars"] == "1800.00" and t[1]["in_cars"] == "1200.00"
    assert t[0]["back"] == "0.00" and t[0]["profit"] == "0.00"


def test_set_split_missing_car_and_bad_value(conn):
    with pytest.raises(investments.Missing):
        investments.set_split(conn, 999999, {"share_a": "0.5"})
    car_id = core.add_car(conn, "KL56MNO", "Audi A3", purchase_price=1000)
    with pytest.raises(ValueError):
        investments.set_split(conn, car_id, {"share_a": "1.5"})
    assert _row(conn, car_id)["share_a"] == "0.5"


def test_business_expenses_split_and_come_off_totals(conn):
    tid = core.add_transaction(conn, date(2026, 3, 1), "Trade insurance", "-200.00", core.EXPENSE_NO_VAT)
    linked = core.add_transaction(conn, date(2026, 3, 2), "Valet", "-50.00", core.EXPENSE_NO_VAT)
    car_id = core.add_car(conn, "PQ78RST", "Kia Rio", purchase_price=2000)
    conn.execute("UPDATE transactions SET car_id = ? WHERE id = ?", (car_id, linked))
    rows = investments.expense_rows(conn)
    assert [r["id"] for r in rows] == [tid]  # the car's valet follows the car, not listed here
    assert rows[0]["cost"] == "200.00" and rows[0]["split_set"] is False
    assert investments.overview(conn)["not_split"]["expenses"] == 1

    assert investments.set_expense_split(conn, tid, {"share_a": "0.6"}) == {"id": tid, "share_a": "0.6000"}
    ov = investments.overview(conn)
    assert ov["not_split"]["expenses"] == 0
    assert ov["totals"][0]["expenses"] == "120.00" and ov["totals"][1]["expenses"] == "80.00"
    assert ov["totals"][0]["made"] == "-120.00"

    with pytest.raises(ValueError):
        investments.set_expense_split(conn, linked, {"share_a": "0.5"})  # linked to a car
    with pytest.raises(investments.Missing):
        investments.set_expense_split(conn, 999999, {"share_a": "0.5"})


def test_capital_typed_plus_tagged_bank_payments(conn):
    paid_in = core.add_transaction(conn, date(2026, 1, 5), "Transfer from director", "20000.00", core.EXCLUDE)
    taken = core.add_transaction(conn, date(2026, 2, 5), "Transfer to director", "-1500.00", core.EXCLUDE)
    expense = core.add_transaction(conn, date(2026, 2, 6), "Fuel", "-40.00", core.EXPENSE_NO_VAT)
    investments.set_capital(conn, {"amounts": ["5000", "0"]})
    assert investments.set_capital_txn(conn, paid_in, {"slot": 0}) == {"id": paid_in, "slot": 0}
    investments.set_capital_txn(conn, taken, {"slot": 0})
    cap = investments.capital(conn)
    assert cap[0]["typed"] == "5000.00" and cap[0]["bank"] == "18500.00" and cap[0]["total"] == "23500.00"
    assert [p["id"] for p in cap[0]["payments"]] == [paid_in, taken]
    assert cap[1]["total"] == "0.00"
    ov = investments.overview(conn)
    assert ov["left"][0] == "23460.00"  # less the 50/50 share of the fuel
    assert ov["left"][1] == "-20.00" and ov["in_bank"] == "23440.00"

    with pytest.raises(ValueError):
        investments.set_capital_txn(conn, expense, {"slot": 1})  # not Exclude
    assert investments.set_capital_txn(conn, taken, {"slot": None}) == {"id": taken, "slot": None}
    assert investments.capital(conn)[0]["bank"] == "20000.00"
    with pytest.raises(investments.Missing):
        investments.set_capital_txn(conn, 999999, {"slot": 0})


def test_directors_defaults_and_save(conn):
    assert investments.directors(conn) == ["Director 1", "Director 2"]
    assert investments.set_directors(conn, {"names": ["Ann Lee", "Bob Ray"]}) == ["Ann Lee", "Bob Ray"]
    assert investments.directors(conn) == ["Ann Lee", "Bob Ray"]
    for bad in (["Only one"], ["a", "b", "c"], ["Ann", "  "]):
        with pytest.raises(ValueError):
            investments.set_directors(conn, {"names": bad})
    assert investments.directors(conn) == ["Ann Lee", "Bob Ray"]


def test_http_round_trip_and_errors(conn, client):
    car_id = _sold_margin_car(conn)
    assert client.get("/api/investments").json()["cars"][0]["car_id"] == car_id
    res = client.put(f"/api/investments/cars/{car_id}", json={"share_a": "0.6"})
    assert res.status_code == 200 and res.json()["share_a"] == "0.6000"
    assert client.put("/api/investments/cars/999999", json={"share_a": "0.5"}).status_code == 404
    assert client.put(f"/api/investments/cars/{car_id}", json={"share_a": "2"}).status_code == 400
    tid = core.add_transaction(conn, date(2026, 3, 1), "Website", "-30.00", core.EXPENSE_NO_VAT)
    assert client.put(f"/api/investments/expenses/{tid}", json={"share_a": "1"}).status_code == 200
    assert client.put("/api/investments/expenses/999999", json={"share_a": "1"}).status_code == 404
    assert client.put("/api/investments/directors", json={"names": ["A B", "C D"]}).json() == {
        "directors": ["A B", "C D"]}
    assert client.get("/api/investments/summary").json()["not_split"] == 0



def _row(paid, share_a="0.5"):
    return {"paid": paid, "share_a": share_a}


def test_settle_short_director_pays_the_other():
    # A 50/50 car for 10,000: I put in 4,000, the other director 6,000.
    r = investments.settle([_row("10000")], [], [{"total": "4000"}, {"total": "6000"}])
    assert r["needed"] == ["5000.00", "5000.00"]
    assert r["short"] == ["1000.00", "0.00"] and r["extra"] == ["0.00", "1000.00"]
    assert r["payments"] == [{"from": 0, "to": 1, "amount": "1000.00"}]


def test_settle_ignores_profit_and_counts_expenses_and_uneven_splits():
    # A car all theirs (share_a 0) for 3,000, a 50/50 expense of 400: needed 200 and 3,200.
    cars = [{**_row("3000", "0"), "profit": "900.00"}]
    r = investments.settle(cars, [_row("400")], [{"total": "0"}, {"total": "3400"}])
    assert r["needed"] == ["200.00", "3200.00"]
    assert r["payments"] == [{"from": 0, "to": 1, "amount": "200.00"}]


def test_settle_other_way_round_and_rest_into_business():
    # Each needs 5,000. The second put in 2,000 and the first only 1,000 extra: the rest goes in.
    r = investments.settle([_row("10000")], [], [{"total": "6000"}, {"total": "2000"}])
    assert r["payments"] == [{"from": 1, "to": 0, "amount": "1000.00"}, {"from": 1, "to": None, "amount": "2000.00"}]


def test_settle_nothing_owed():
    r = investments.settle([_row("2000")], [], [{"total": "1000"}, {"total": "1000"}])
    assert r["payments"] == [] and r["short"] == ["0.00", "0.00"]
