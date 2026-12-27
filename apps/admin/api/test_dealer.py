"""Tests for dealer.py. Run from apps/admin/api with: python -m pytest test_dealer.py -q

The database tests need a PostgreSQL that may be used for tests only, given as
DEALER_TEST_DATABASE_URL. Each test works in its own throwaway schema, which is dropped after.
Without that variable (or without a reachable server) those tests are skipped; the rest run anywhere.
"""
import os
import socket
import uuid
from datetime import date, datetime
from decimal import Decimal
from urllib.parse import urlparse

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import core
import dealer
import users

TODAY = date(2026, 12, 3)


# ---------------------------------------------------------------- pure logic

def test_steps_are_the_six_delivery_steps():
    assert dealer.STEPS == ["Deposit taken", "Prep and valet", "MOT and service", "Paperwork",
                            "Ready to collect", "Handed over"]
    assert dealer.HANDED_OVER == 5


@pytest.mark.parametrize("raw, expected", [("1,234.5", "1234.50"), ("£99", "99.00"), (12.345, "12.35"),
                                           (Decimal("0"), "0.00")])
def test_money_is_pence_text(raw, expected):
    assert dealer._money(raw, "Buy") == expected


def test_money_blank_is_null_for_sale_and_zero_for_costs():
    assert dealer._money("", "Sale") is None
    assert dealer._money(None, "Fees", cost=True) == "0.00"


@pytest.mark.parametrize("raw", ["abc", "-5", "NaN", "Infinity"])
def test_money_rejects_bad_amounts(raw):
    with pytest.raises(ValueError):
        dealer._money(raw, "Buy")


def test_clock_and_due_parsing():
    assert dealer._clock("9:05") == "09:05"
    assert dealer._clock("") == ""
    with pytest.raises(ValueError):
        dealer._clock("25:00")
    assert dealer._due("2026-12-03T10:30") == "2026-12-03T10:30"
    with pytest.raises(ValueError):
        dealer._due("")


def test_buy_values_validate_status_scheme_and_costs():
    vals = dealer._buy_values({"status": "offered", "scheme": "Standard", "fees": None, "sale": " "})
    assert vals == {"status": "offered", "scheme": "Standard", "fees": "0.00", "sale": None}
    with pytest.raises(ValueError):
        dealer._buy_values({"status": "sold"})
    with pytest.raises(ValueError):
        dealer._buy_values({"scheme": "VAT"})


def test_fmt_handles_floats_from_invoice_totals():
    assert dealer._fmt(1234.5) == "1234.50"
    assert dealer._fmt(Decimal("0.1") + Decimal("0.2")) == "0.30"
    assert dealer._fmt(None) is None


def test_routes_are_declared_with_their_paths():
    app = FastAPI()

    def fake_db():
        yield None

    dealer.register(app, fake_db, biz=lambda conn: None, period_of=lambda conn, p: None)
    paths = app.openapi()["paths"]
    for path in ["/api/dealer/customers", "/api/dealer/buy", "/api/dealer/buy/{item_id}",
                 "/api/dealer/deliveries", "/api/dealer/deliveries/{car_id}", "/api/dealer/bookings",
                 "/api/dealer/bookings/{booking_id}", "/api/dealer/calls", "/api/dealer/calls/{call_id}",
                 "/api/dealer/mots", "/api/dealer/mots/{car_id}/reminded", "/api/dealer/summary"]:
        assert path in paths, path
    assert "from" in {p["name"] for p in paths["/api/dealer/bookings"]["get"]["parameters"]}


def test_dealer_pages_and_permissions():
    for page in ["dealer", "buy", "customers", "deliveries", "aftersales"]:
        assert page in users.USER_PAGES
    admin = {"role": "admin"}
    user = {"role": "user"}
    perms = {k: True for k in users.PERMISSIONS}
    assert users.decide(admin, "POST", "/api/dealer/buy", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/dealer/summary", perms) == ("allow", "")
    assert users.decide(user, "POST", "/api/dealer/calls", perms) == ("queue", "dealer")
    assert users.decide(user, "DELETE", "/api/dealer/buy/3", perms) == ("queue", "dealer")
    switched_off = {**perms, "dealer": False}
    assert users.decide(user, "PATCH", "/api/dealer/deliveries/4", switched_off)[0] == "deny"
    assert users.decide(user, "PUT", "/api/dealer/buy/3", perms)[0] == "deny"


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
    schema = f"dealer_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    dealer.ensure(c)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


def _car(conn, reg="AB12CDE", sold=True, mot=None, buyer=None):
    car_id = core.add_car(conn, reg, "Ford Focus", purchase_date=date(2026, 1, 5), purchase_price=5000)
    if sold:
        core.record_sale(conn, car_id, date(2026, 11, 25), 7000)
    if mot:
        conn.execute("UPDATE cars SET mot_expiry = ? WHERE id = ?", (mot, car_id))
    if buyer:
        conn.execute("UPDATE cars SET buyer_name = ? WHERE id = ?", (buyer, car_id))
    return car_id


def _invoice(conn, car_id, number="1001", name="Jane Doe", email="jane@example.com", phone="", price="1000"):
    conn.execute(
        "INSERT INTO invoices (invoice_no, invoice_date, vehicle_id, buyer_name, buyer_address, buyer_email, "
        "buyer_phone, pricing, items, created_at) VALUES (?, '2026-11-01', ?, ?, ?, ?, ?, ?, '[]', '2026-11-01')",
        (number, car_id, name, '["1 High Street", "Leeds"]', email, phone, f'{{"selling_price": "{price}"}}'))
    return conn.execute("SELECT id FROM invoices WHERE invoice_no = ?", (number,)).fetchone()["id"]


def test_buy_list_round_trip(conn):
    item = dealer.buy_create(conn, {"title": "Golf", "buy": "£1,200", "fees": "25", "sale": "1500"})
    assert item["buy"] == "1200.00" and item["sale"] == "1500.00"
    assert item["fees"] == "25.00" and item["transport"] == "0.00" and item["status"] == "watching"
    item = dealer.buy_update(conn, item["id"], {"status": "bought", "notes": "  viewed  "})
    assert item["status"] == "bought" and item["notes"] == "viewed"
    assert [i["id"] for i in dealer.buy_list(conn)] == [item["id"]]
    dealer.buy_delete(conn, item["id"])
    with pytest.raises(dealer.Missing):
        dealer.buy_update(conn, item["id"], {"status": "dropped"})


def test_buy_create_can_start_blank(conn):
    """"Add a car" makes the row first; the title and reg are typed into it after."""
    item = dealer.buy_create(conn, {})
    assert item["title"] == "" and item["reg"] == "" and item["buy"] is None and item["status"] == "watching"
    item = dealer.buy_update(conn, item["id"], {"title": "Golf", "reg": "AB12CDE"})
    assert item["title"] == "Golf" and item["reg"] == "AB12CDE"


def test_deliveries_steps_late_and_handed_over_window(conn):
    car_id = _car(conn)
    rows = dealer.delivery_list(conn, TODAY)["cars"]
    assert [r["car_id"] for r in rows] == [car_id] and rows[0]["step"] == 0 and rows[0]["late"] is False
    assert rows[0]["sale_price"] == "7000.00"

    row = dealer.delivery_update(conn, car_id, {"step": 2, "handover_date": "2026-11-30"}, TODAY)
    assert row["step"] == 2 and row["late"] is True  # handover date has passed, not handed over

    row = dealer.delivery_update(conn, car_id, {"step": 5}, TODAY)
    assert row["handover_date"] == "2026-11-30"  # kept when one is already set
    assert len(dealer.delivery_list(conn, TODAY)["cars"]) == 1  # handed over, still listed
    assert dealer.delivery_list(conn, date(2027, 1, 15))["cars"] == []  # more than 30 days on

    with pytest.raises(ValueError):
        dealer.delivery_update(conn, car_id, {"step": 6}, TODAY)


def test_old_untracked_sales_stay_off_the_board(conn):
    car_id = _car(conn)
    assert dealer.delivery_list(conn, date(2026, 12, 20))["cars"] == []  # sold 25 days before, never tracked
    dealer.delivery_update(conn, car_id, {"step": 1}, TODAY)
    assert len(dealer.delivery_list(conn, date(2026, 12, 20))["cars"]) == 1  # tracked, so it stays


def test_delivery_needs_a_sold_car(conn):
    car_id = _car(conn, sold=False)
    with pytest.raises(ValueError):
        dealer.delivery_update(conn, car_id, {"step": 1}, TODAY)


def test_bookings_from_date_and_order(conn):
    dealer.booking_create(conn, {"date": "2026-12-03", "time": "9:30", "customer_name": "Sam"})
    dealer.booking_create(conn, {"date": "2026-12-01", "time": "", "customer_name": "Old"})
    listed = dealer.booking_list(conn, "2026-12-01")
    assert [b["customer_name"] for b in listed] == ["Old", "Sam"] and listed[1]["time"] == "09:30"
    assert [b["customer_name"] for b in dealer.booking_list(conn, "2026-12-02")] == ["Sam"]
    with pytest.raises(ValueError):
        dealer.booking_create(conn, {"date": "2026-12-03"})


def test_calls_late_done_and_seven_day_window(conn):
    call = dealer.call_create(conn, {"name": "Pat", "phone": "0113", "due_at": "2020-01-01T09:00"})
    assert call["late"] is True
    call = dealer.call_update(conn, call["id"], {"done": True})
    assert call["done"] is True and call["late"] is False and call["done_at"]
    assert [c["id"] for c in dealer.call_list(conn)] == [call["id"]]
    later = datetime(2030, 1, 1, 9, 0)
    assert dealer.call_list(conn, now=later) == []
    with pytest.raises(ValueError):
        dealer.call_update(conn, call["id"], {"done": "yes"})


def test_mot_list_and_reminder_reset_on_new_date(conn):
    car_id = _car(conn, sold=False, mot="2026-12-20")
    mots = dealer.mot_list(conn, 60, TODAY)
    assert len(mots) == 1 and mots[0]["days"] == 17 and mots[0]["owner"] == "stock"
    assert mots[0]["reminded_at"] is None
    dealer.mot_reminded(conn, car_id)
    assert dealer.mot_list(conn, 60, TODAY)[0]["reminded_at"]
    conn.execute("UPDATE cars SET mot_expiry = ? WHERE id = ?", ("2027-12-20", car_id))
    assert dealer.mot_list(conn, 60, TODAY) == []  # outside the window
    assert dealer.mot_list(conn, 400, TODAY)[0]["reminded_at"] is None  # new date, not reminded yet


def test_customers_from_invoices_with_payments(conn):
    car_id = _car(conn, buyer="Jane Doe", mot="2027-03-01")
    inv_id = _invoice(conn, car_id)
    core.add_payment(conn, inv_id, date(2026, 11, 2), 400)
    customers = dealer.customer_list(conn, TODAY)
    assert len(customers) == 1
    c = customers[0]
    assert c["key"] == "jane doe|jane@example.com" and c["address"] == "1 High Street, Leeds"
    assert c["spent"] == "1000.00" and c["owed"] == "600.00"
    assert c["next_mot"] == "2027-03-01" and c["cars"][0]["reg"] == "AB12CDE"
    assert c["invoices"][0]["paid"] == "400.00" and c["invoices"][0]["void"] is False


def test_summary_counts(conn):
    car_id = _car(conn)
    _invoice(conn, car_id)
    dealer.call_create(conn, {"name": "Pat", "due_at": "2020-01-01T09:00"})
    dealer.buy_create(conn, {"title": "Astra", "status": "offered"})
    s = dealer.dealer_summary(conn, None, TODAY)
    assert s["calls"] == {"open": 1, "late": 1, "first_late": "Pat",
                          "next": [{"name": "Pat", "due_at": "2020-01-01T09:00", "late": True}]}
    assert s["deliveries"] == {"open": 1, "late": 0}
    assert s["buy"]["count"] == 1 and s["buy"]["best"][0]["title"] == "Astra"
    assert s["recent_invoices"][0]["total"] == "1000.00"


@pytest.fixture
def client(conn):
    app = FastAPI()

    def db():
        yield conn

    dealer.register(app, db, biz=lambda c: None, period_of=lambda c, p: None)
    return TestClient(app)


def test_http_round_trip_and_errors(conn, client):
    res = client.post("/api/dealer/buy", json={"title": "Golf", "buy": "900"})
    assert res.status_code == 200 and res.json()["buy"] == "900.00"
    item_id = res.json()["id"]
    assert client.patch(f"/api/dealer/buy/{item_id}", json={"status": "bought"}).json()["status"] == "bought"
    assert client.get("/api/dealer/buy").json()["items"][0]["id"] == item_id
    assert client.patch("/api/dealer/buy/99999", json={"status": "bought"}).status_code == 404
    assert client.post("/api/dealer/buy", json={"title": "X", "status": "sold"}).status_code == 400
    assert client.get("/api/dealer/bookings", params={"from": "nonsense"}).status_code == 400
    assert client.delete(f"/api/dealer/buy/{item_id}").status_code == 200
    assert client.get("/api/dealer/calls").json() == {"calls": []}
    assert client.get("/api/dealer/mots", params={"days": 0}).status_code == 422


def test_profit_trend_counts_the_last_30_days_and_the_30_before():
    today = date(2026, 12, 3)
    cars = [
        {"sale_date": date(2026, 12, 3), "profit": Decimal("500"), "takings": Decimal("9000")},   # today
        {"sale_date": date(2026, 11, 4), "profit": Decimal("-100"), "takings": Decimal("4000")},  # first day
        {"sale_date": date(2026, 11, 3), "profit": Decimal("250"), "takings": Decimal("5000")},   # the 30 before
        {"sale_date": None, "profit": None, "takings": None},                                     # in stock
    ]
    t = dealer.profit_trend(None, today, cars)
    assert len(t["days"]) == 30
    assert t["days"][0] == {"date": "2026-11-04", "profit": "-100.00"}
    assert t["days"][-1] == {"date": "2026-12-03", "profit": "500.00"}
    assert t["total"] == "400.00" and t["previous"] == "250.00"
    assert t["cars"] == 2 and t["takings"] == "13000.00" and t["per_car"] == "200.00"
    empty = dealer.profit_trend(None, today, [])
    assert empty["total"] == "0.00" and empty["per_car"] is None


def test_customer_summary_counts_new_this_month():
    customers = [
        {"name": "Amira Khan", "invoices": [{"invoice_date": "2026-12-01"}]},
        {"name": "Tom Reeves", "invoices": [{"invoice_date": "2026-12-02"}, {"invoice_date": "2025-03-01"}]},
        {"name": "Grace Bennett", "invoices": [{"invoice_date": "2026-11-20"}]},
        {"name": "Lee", "invoices": []},
        {"name": "Fifth", "invoices": [{"invoice_date": None}]},
    ]
    s = dealer.customer_summary(customers, date(2026, 12, 3))
    assert s == {"count": 5, "new_this_month": 1, "recent": ["Amira Khan", "Tom Reeves", "Grace Bennett", "Lee"]}


def test_profit_trend_average_days_in_stock():
    cars = [{"sale_date": date(2026, 12, 1), "profit": Decimal("10"), "takings": Decimal("1"), "days_in_stock": 20},
            {"sale_date": date(2026, 12, 2), "profit": Decimal("10"), "takings": Decimal("1"), "days_in_stock": 27}]
    assert dealer.profit_trend(None, date(2026, 12, 3), cars)["avg_days"] == 24
