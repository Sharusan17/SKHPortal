"""Tests for two totals: bank money in and out, and what a customer has spent.

Run from apps/admin/api with: python -m pytest test_money_totals.py -q
They need DEALER_TEST_DATABASE_URL (see test_dealer.py); without it they skip.
"""
import json
import uuid
from datetime import date

import pytest

import core
import dealer
from test_dealer import _db_url

Q1 = core.Quarter(date(2026, 1, 1), date(2026, 3, 31))


@pytest.fixture
def conn(tmp_path):
    schema = f"totals_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    dealer.ensure(c)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


def _sold(conn, number, price, px=0):
    """A margin car bought for 3,000, sold to the same made-up buyer on its own invoice."""
    car_id = core.add_car(conn, f"AB{number}", "Ford Focus", core.MARGIN, date(2026, 1, 5), 3000)
    pricing = {**{k: 0 for k in core.INVOICE_PRICING}, "selling_price": price, "px_allowance": px}
    conn.execute("INSERT INTO invoices (invoice_no, invoice_date, vehicle_id, buyer_name, buyer_address, buyer_email, "
                 "buyer_phone, vehicle, pricing, items, created_at) VALUES (?, '2026-02-01', ?, 'Test Buyer', '[]', "
                 "'t@example.com', '', '{}', ?, '[]', '2026-02-01')", (number, car_id, json.dumps(pricing)))
    inv = core.get_invoice(conn, conn.execute("SELECT id FROM invoices WHERE invoice_no = ?", (number,)).fetchone()["id"])
    core._apply_sale(conn, inv)
    return inv["id"]


def _buyer(conn):
    (c,) = dealer.customer_list(conn)
    return c


def test_bank_money_leaves_out_cash_and_card_but_vat_keeps_them(conn):
    core.add_transaction(conn, date(2026, 1, 10), "Sale", "500", core.OTHER_SALE_NO_VAT)
    core.add_transaction(conn, date(2026, 1, 11), "Rent", "-120", core.EXPENSE_VAT)
    core.add_expense(conn, date(2026, 1, 12), "Oil", "36", "Parts", "Cash")
    core.add_expense(conn, date(2026, 1, 13), "Mats", "60", "Parts", "Personal card")
    core.add_expense(conn, date(2026, 1, 14), "Oil back", "12", "Parts", "Cash", refund=True)
    p = core.quarter_progress(conn, Q1)
    assert (p.money_in, p.money_out) == (500, 120)
    assert p.total == 5  # they still need categorising and receipts like any other line
    period = core.Period("q", "quarter", "Q1", Q1.start, Q1.end)
    assert core.period_summary(conn, period)["bank"] == {"money_in": 500, "money_out": 120, "lines": 2}
    rep = core.report(conn, period, "quarter", Q1.end)["total"]
    assert (rep["money_in"], rep["money_out"]) == (500, 120)
    assert core.calculate_return(conn, Q1).boxes[4] == 34  # (120 + 36 + 60 - 12) / 6


def test_price_reduction_comes_off_spent(conn):
    inv = _sold(conn, "1001", 4200)
    assert _buyer(conn)["spent"] == "4200.00"
    core.create_credit_note(conn, inv, "discount", "2026-02-10", "600", "scratch")
    assert (_buyer(conn)["spent"], _buyer(conn)["owed"]) == ("3600.00", "3600.00")


def test_returned_car_is_not_spent_and_other_cars_still_are(conn):
    kept, back = _sold(conn, "1001", 4200), _sold(conn, "1002", 9000, px=2000)
    assert _buyer(conn)["spent"] == "13200.00"  # the part-exchange is part of what they paid
    core.create_credit_note(conn, back, "discount", "2026-02-10", "500")
    core.create_credit_note(conn, back, "return", "2026-02-20")
    assert (_buyer(conn)["spent"], _buyer(conn)["owed"]) == ("4200.00", "4200.00")
    assert kept
