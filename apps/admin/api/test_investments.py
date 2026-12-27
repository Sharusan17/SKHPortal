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
    assert str(investments._share("0.6")) == "0.6000"
    assert str(investments._share(" 0.25 ")) == "0.2500"


@pytest.mark.parametrize("raw", [-0.1, 1.5, "abc", True, False, "", "   ", None, "NaN", "Infinity"])
def test_share_rejects_bad_values(raw):
    with pytest.raises(ValueError):
        investments._share(raw)


def test_equal_split_adds_to_one():
    assert investments.equal([0, 1]) == {0: Decimal("0.5000"), 1: Decimal("0.5000")}
    thirds = investments.equal([0, 1, 4])
    assert thirds == {0: Decimal("0.3334"), 1: Decimal("0.3333"), 4: Decimal("0.3333")}
    assert sum(thirds.values()) == 1


def test_default_split_is_the_original_two():
    assert investments.default_ids([0, 1, 2]) == [0, 1]
    assert investments.default_ids([2, 1, 0]) == [1, 0]
    assert investments.default_ids([0, 2, 3]) == [0, 2]  # one of the two removed: the first two
    assert investments.default_ids([4]) == [4]


def test_parse_shares_checks_ids_and_total():
    assert investments.parse_shares({"0": "0.5", "2": 0.25, "1": "0.25"}, [0, 1, 2]) == {
        0: Decimal("0.5000"), 2: Decimal("0.2500"), 1: Decimal("0.2500")}
    # thirds typed to four places still add up to exactly 1, zeros are dropped
    got = investments.parse_shares({"0": "0.3333", "1": "0.3333", "2": "0.3333", "3": "0"}, [0, 1, 2, 3])
    assert sum(got.values()) == 1 and 3 not in got
    for bad in ({"0": "0.5"}, {"9": "1"}, {"x": "1"}, {}, None, {"0": "0.7", "1": "0.7"}):
        with pytest.raises(ValueError):
            investments.parse_shares(bad, [0, 1, 2, 3])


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


def _sp(a, b=None, c=None):
    out = {"0": a, "1": b if b is not None else str(1 - Decimal(a))}
    if c is not None:
        out["2"] = c
    return out


def test_totals_pure_cars_and_business_expenses():
    cars = [
        {"shares": _sp("0.6"), "paid": "5000.00", "cost": "5000.00", "profit": None},   # unsold: in cars
        {"shares": _sp("0.5"), "paid": "5072.00", "cost": "5060.00", "profit": "1000.00"},  # sold
    ]
    expenses = [{"shares": _sp("0.6"), "cost": "100.00"}]
    t = investments.totals([0, 1], cars, expenses)
    assert t[0]["in_cars"] == "3000.00" and t[1]["in_cars"] == "2000.00"
    assert t[0]["back"] == "3030.00" and t[1]["back"] == "3030.00"
    assert t[0]["profit"] == "500.00" and t[1]["profit"] == "500.00"
    assert t[0]["expenses"] == "60.00" and t[1]["expenses"] == "40.00"
    assert t[0]["made"] == "440.00" and t[1]["made"] == "460.00"
    assert t[0]["cars"] == 2 and t[1]["cars"] == 2


def test_totals_three_directors_and_a_car_all_one_persons():
    cars = [{"shares": {"2": "1"}, "paid": "3000.00", "cost": "3000.00", "profit": None},
            {"shares": _sp("0.5", "0.25", "0.25"), "paid": "4000.00", "cost": "4000.00", "profit": "800.00"}]
    t = investments.totals([0, 1, 2], cars, [{"shares": _sp("0.5", "0.25", "0.25"), "cost": "200.00"}])
    assert [x["in_cars"] for x in t] == ["0.00", "0.00", "3000.00"]
    assert [x["profit"] for x in t] == ["400.00", "200.00", "200.00"]
    assert [x["made"] for x in t] == ["300.00", "150.00", "150.00"]
    assert [x["cars"] for x in t] == [1, 1, 2]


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
    assert row["shares"] == {"0": "0.5000", "1": "0.5000"} and row["split_set"] is False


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
    assert investments.set_split(conn, car_id, {"shares": _sp("0.6")}) == {
        "car_id": car_id, "shares": {"0": "0.6000", "1": "0.4000"}}
    row = _row(conn, car_id)
    assert row["shares"] == {"0": "0.6000", "1": "0.4000"} and row["split_set"] is True
    profit, cost = Decimal(row["profit"]), Decimal(row["cost"])
    t = investments.totals([0, 1], [row], [])
    assert t[0]["back"] == str(core.pence((cost + profit) * Decimal("0.6")))
    assert t[1]["back"] == str(core.pence((cost + profit) * Decimal("0.4")))
    assert t[0]["profit"] == str(core.pence(profit * Decimal("0.6")))
    assert t[0]["made"] == t[0]["profit"] and t[0]["in_cars"] == "0.00"


def test_unsold_car_counts_as_money_in_cars(conn):
    car_id = core.add_car(conn, "FG34HIJ", "VW Golf", purchase_date=date(2026, 3, 1), purchase_price=3000)
    investments.set_split(conn, car_id, {"shares": {"0": 0.6, "1": 0.4}})
    t = investments.overview(conn)["totals"]
    assert t[0]["in_cars"] == "1800.00" and t[1]["in_cars"] == "1200.00"
    assert t[0]["back"] == "0.00" and t[0]["profit"] == "0.00"


def test_set_split_missing_car_and_bad_value(conn):
    with pytest.raises(investments.Missing):
        investments.set_split(conn, 999999, {"shares": _sp("0.5")})
    car_id = core.add_car(conn, "KL56MNO", "Audi A3", purchase_price=1000)
    for bad in ({"0": "1.5"}, {"0": "0.5"}, {"7": "1"}):
        with pytest.raises(ValueError):
            investments.set_split(conn, car_id, {"shares": bad})
    assert _row(conn, car_id)["split_set"] is False


def test_business_expenses_split_and_come_off_totals(conn):
    tid = core.add_transaction(conn, date(2026, 3, 1), "Trade insurance", "-200.00", core.EXPENSE_NO_VAT)
    linked = core.add_transaction(conn, date(2026, 3, 2), "Valet", "-50.00", core.EXPENSE_NO_VAT)
    car_id = core.add_car(conn, "PQ78RST", "Kia Rio", purchase_price=2000)
    conn.execute("UPDATE transactions SET car_id = ? WHERE id = ?", (car_id, linked))
    rows = investments.expense_rows(conn)
    assert [r["id"] for r in rows] == [tid]  # the car's valet follows the car, not listed here
    assert rows[0]["cost"] == "200.00" and rows[0]["split_set"] is False
    assert investments.overview(conn)["not_split"]["expenses"] == 1

    assert investments.set_expense_split(conn, tid, {"shares": _sp("0.6")}) == {
        "id": tid, "shares": {"0": "0.6000", "1": "0.4000"}}
    ov = investments.overview(conn)
    assert ov["not_split"]["expenses"] == 0
    assert ov["totals"][0]["expenses"] == "120.00" and ov["totals"][1]["expenses"] == "80.00"
    assert ov["totals"][0]["made"] == "-120.00"

    with pytest.raises(ValueError):
        investments.set_expense_split(conn, linked, {"shares": _sp("0.5")})  # linked to a car
    with pytest.raises(investments.Missing):
        investments.set_expense_split(conn, 999999, {"shares": _sp("0.5")})


def test_capital_typed_plus_tagged_bank_payments(conn):
    paid_in = core.add_transaction(conn, date(2026, 1, 5), "Transfer from director", "20000.00", core.EXCLUDE)
    taken = core.add_transaction(conn, date(2026, 2, 5), "Transfer to director", "-1500.00", core.EXCLUDE)
    expense = core.add_transaction(conn, date(2026, 2, 6), "Fuel", "-40.00", core.EXPENSE_NO_VAT)
    investments.set_capital(conn, {"amounts": {"0": "5000", "1": "0"}})
    assert investments.set_capital_txn(conn, paid_in, {"person": 0}) == {"id": paid_in, "person": 0}
    investments.set_capital_txn(conn, taken, {"person": 0})
    cap = investments.capital(conn)
    assert cap[0]["typed"] == "5000.00" and cap[0]["bank"] == "18500.00" and cap[0]["total"] == "23500.00"
    assert [p["id"] for p in cap[0]["payments"]] == [paid_in, taken]
    assert cap[1]["total"] == "0.00"
    ov = investments.overview(conn)
    assert ov["left"][0] == "23480.00"  # less their half (£20) of the £40 fuel
    assert ov["left"][1] == "-20.00" and ov["in_bank"] == "23460.00"  # 5000 + 20000 - 1500 - 40

    with pytest.raises(ValueError):
        investments.set_capital_txn(conn, expense, {"person": 1})  # not Exclude
    with pytest.raises(ValueError):
        investments.set_capital_txn(conn, paid_in, {"person": 9})  # not a director
    assert investments.set_capital_txn(conn, taken, {"person": None}) == {"id": taken, "person": None}
    assert investments.capital(conn)[0]["bank"] == "20000.00"
    with pytest.raises(investments.Missing):
        investments.set_capital_txn(conn, 999999, {"person": 0})


def test_directors_defaults_add_rename_remove(conn):
    assert investments.people(conn) == [{"id": 0, "name": "Investor 1"}, {"id": 1, "name": "Investor 2"}]
    ppl = investments.set_people(conn, {"directors": [{"id": 1, "name": "Bob Ray"}, {"id": 0, "name": "Ann Lee"},
                                                      {"name": "Cat Fox"}]})
    assert ppl == [{"id": 1, "name": "Bob Ray"}, {"id": 0, "name": "Ann Lee"}, {"id": 2, "name": "Cat Fox"}]
    assert investments.directors(conn) == ["Bob Ray", "Ann Lee", "Cat Fox"]
    # a car not split yet stays 50/50 between the original two; the new director has 0%
    car_id = core.add_car(conn, "UV90WXY", "Mini", purchase_price=3000)
    assert _row(conn, car_id)["shares"] == {"0": "0.5000", "1": "0.5000"}
    investments.set_split(conn, car_id, {"shares": {"2": "1"}})
    with pytest.raises(ValueError):  # Cat still has a car
        investments.set_people(conn, {"directors": [{"id": 1, "name": "Bob Ray"}, {"id": 0, "name": "Ann Lee"}]})
    investments.set_split(conn, car_id, {"shares": {"0": "1"}})
    assert investments.set_people(conn, {"directors": [{"id": 0, "name": "Ann Lee"}, {"id": 1, "name": "Bob Ray"}]}) == [
        {"id": 0, "name": "Ann Lee"}, {"id": 1, "name": "Bob Ray"}]
    for bad in ([], [{"name": " "}], [{"id": 7, "name": "X"}], [{"id": 0, "name": "A"}, {"id": 0, "name": "B"}]):
        with pytest.raises(ValueError):
            investments.set_people(conn, {"directors": bad})


def test_two_person_data_carries_over_once(tmp_path):
    schema = f"investments_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    try:
        c.executescript(investments.SCHEMA)
        car_id = core.add_car(c, "AA11AAA", "Seat Ibiza", purchase_price=2000)
        tid = core.add_transaction(c, date(2026, 3, 1), "Insurance", "-100.00", core.EXPENSE_NO_VAT)
        cap_in = core.add_transaction(c, date(2026, 1, 1), "From director", "5000.00", core.EXCLUDE)
        c.execute("INSERT INTO investment_splits (car_id, share_a, updated_at) VALUES (?, '0.7000', 'x')", (car_id,))
        c.execute("INSERT INTO investment_expense_splits (txn_id, share_a, updated_at) VALUES (?, '1.0000', 'x')", (tid,))
        c.execute("INSERT INTO investment_directors (slot, name) VALUES (1, 'Bob Ray')")
        c.execute("INSERT INTO investment_capital (slot, amount, updated_at) VALUES (0, '1000.00', 'x')")
        c.execute("INSERT INTO investment_capital_txns (txn_id, slot, updated_at) VALUES (?, 1, 'x')", (cap_in,))
        investments.ensure(c)
        investments.ensure(c)  # a second start changes nothing
        ov = investments.overview(c)
        assert ov["directors"] == ["Investor 1", "Bob Ray"]
        assert next(x for x in ov["cars"] if x["car_id"] == car_id)["shares"] == {"0": "0.7000", "1": "0.3000"}
        assert next(x for x in ov["all_expenses"] if x["id"] == tid)["shares"] == {"0": "1.0000"}
        assert [x["total"] for x in ov["capital"]] == ["1000.00", "5000.00"]
    finally:
        c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
        c.close()


def test_http_round_trip_and_errors(conn, client):
    car_id = _sold_margin_car(conn)
    assert client.get("/api/investments").json()["cars"][0]["car_id"] == car_id
    res = client.put(f"/api/investments/cars/{car_id}", json={"shares": _sp("0.6")})
    assert res.status_code == 200 and res.json()["shares"]["0"] == "0.6000"
    assert client.put("/api/investments/cars/999999", json={"shares": _sp("0.5")}).status_code == 404
    assert client.put(f"/api/investments/cars/{car_id}", json={"shares": {"0": "2"}}).status_code == 400
    tid = core.add_transaction(conn, date(2026, 3, 1), "Website", "-30.00", core.EXPENSE_NO_VAT)
    assert client.put(f"/api/investments/expenses/{tid}", json={"shares": {"0": "1"}}).status_code == 200
    assert client.put("/api/investments/expenses/999999", json={"shares": {"0": "1"}}).status_code == 404
    body = {"directors": [{"id": 0, "name": "A B"}, {"id": 1, "name": "C D"}, {"name": "E F"}]}
    assert client.put("/api/investments/directors", json=body).json()["people"][2] == {"id": 2, "name": "E F"}
    assert client.get("/api/investments/capital-txns").json()["people"][2]["name"] == "E F"
    assert client.get("/api/investments/summary").json()["not_split"] == 0




def _item(paid, shares=None):
    return {"paid": paid, "shares": shares or _sp("0.5")}


def test_settle_short_director_pays_the_other():
    # A 50/50 car for 10,000: I put in 4,000, the other director 6,000.
    r = investments.settle([0, 1], [_item("10000")], [], [{"total": "4000"}, {"total": "6000"}])
    assert r["needed"] == ["5000.00", "5000.00"]
    assert r["short"] == ["1000.00", "0.00"] and r["extra"] == ["0.00", "1000.00"]
    assert r["payments"] == [{"from": 0, "to": 1, "amount": "1000.00"}]


def test_settle_ignores_profit_and_counts_expenses_and_uneven_splits():
    # A car all theirs for 3,000, a 50/50 expense of 400: needed 200 and 3,200.
    cars = [{**_item("3000", {"1": "1"}), "profit": "900.00"}]
    r = investments.settle([0, 1], cars, [_item("400")], [{"total": "0"}, {"total": "3400"}])
    assert r["needed"] == ["200.00", "3200.00"]
    assert r["payments"] == [{"from": 0, "to": 1, "amount": "200.00"}]


def test_settle_other_way_round_and_rest_into_business():
    # Each needs 5,000. The second put in 2,000 and the first only 1,000 extra: the rest goes in.
    r = investments.settle([0, 1], [_item("10000")], [], [{"total": "6000"}, {"total": "2000"}])
    assert r["payments"] == [{"from": 1, "to": 0, "amount": "1000.00"}, {"from": 1, "to": None, "amount": "2000.00"}]


def test_settle_three_directors():
    # Three cars of 6,000, one each, plus one 3,000 car split three ways: each needs 7,000.
    cars = [_item("6000", {"0": "1"}), _item("6000", {"1": "1"}), _item("6000", {"5": "1"}),
            _item("3000", {"0": "0.3334", "1": "0.3333", "5": "0.3333"})]
    r = investments.settle([0, 1, 5], cars, [], [{"total": "9000"}, {"total": "6000"}, {"total": "6000"}])
    assert r["needed"] == ["7000.20", "6999.90", "6999.90"]
    assert r["extra"][0] == "1999.80"
    assert r["payments"] == [{"from": 1, "to": 0, "amount": "999.90"}, {"from": 2, "to": 0, "amount": "999.90"}]


def test_settle_nothing_owed():
    r = investments.settle([0, 1], [_item("2000")], [], [{"total": "1000"}, {"total": "1000"}])
    assert r["payments"] == [] and r["short"] == ["0.00", "0.00"]


def test_fixed_amount_then_rest_split():
    # Paid 10,000 on the car: Lakshan (2) put in 4,762.05, the rest 50/50 between 0 and 1.
    eff = investments.effective(Decimal("10000"), {2: Decimal("4762.05")}, {0: Decimal("0.5"), 1: Decimal("0.5")})
    assert sum(eff.values()) == 1
    assert core.pence(eff[2] * 10000) == Decimal("4762.05")
    assert core.pence(eff[0] * 10000) == Decimal("2618.98") and eff[0] == eff[1]
    # on a dearer car it still comes back to the penny
    big = investments.effective(Decimal("38517.40"), {2: Decimal("4762.05")}, {0: Decimal("0.5"), 1: Decimal("0.5")})
    assert core.pence(big[2] * Decimal("38517.40")) == Decimal("4762.05")


def test_fixed_amount_edge_cases():
    rest = {0: Decimal("0.5"), 1: Decimal("0.5")}
    assert investments.effective(Decimal("1000"), {}, rest) == rest
    # fixed covers everything (or more): all to the fixed directors, in proportion
    assert investments.effective(Decimal("1000"), {2: Decimal("1500")}, rest) == {2: Decimal("1")}
    # nobody shares the rest: the fixed directors take it in proportion
    assert investments.effective(Decimal("1000"), {2: Decimal("300"), 3: Decimal("100")}, {}) == {
        2: Decimal("0.7500"), 3: Decimal("0.2500")}


def test_parse_fixed():
    assert investments.parse_fixed({"2": "4,762.05", "0": ""}, [0, 1, 2]) == {2: Decimal("4762.05")}
    assert investments.parse_fixed(None, [0, 1]) == {}
    for bad in ({"9": "10"}, {"0": "-5"}, ["x"]):
        with pytest.raises(ValueError):
            investments.parse_fixed(bad, [0, 1, 2])


def test_car_with_a_fixed_amount_saves_and_reads_back(conn):
    car_id = _sold_margin_car(conn)  # 5,060 paid
    investments.set_people(conn, {"directors": [{"id": 0, "name": "A"}, {"id": 1, "name": "B"}, {"name": "L"}]})
    res = investments.set_split(conn, car_id, {"fixed": {"2": "2000"}, "shares": {"0": "0.5", "1": "0.5"}})
    assert res["fixed"] == {"2": "2000.00"}
    row = _row(conn, car_id)
    assert row["fixed"] == {"2": "2000.00"} and row["rest"] == {"0": "0.5000", "1": "0.5000"}
    assert core.pence(Decimal(row["shares"]["2"]) * Decimal(row["paid"])) == Decimal("2000.00")
    with pytest.raises(ValueError):  # can't be fixed and share the rest
        investments.set_split(conn, car_id, {"fixed": {"0": "100"}, "shares": {"0": "1"}})
    investments.set_split(conn, car_id, {"shares": {"0": "1"}})  # a plain split clears the fixed amount
    assert _row(conn, car_id)["fixed"] == {}
