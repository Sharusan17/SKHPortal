"""Tests for VAT typed on a cost that normally has none, extras on car
invoices, and service invoices, which stay out of the books.

Run from apps/admin/api with: python -m pytest test_vat_checks.py -q
They need DEALER_TEST_DATABASE_URL (see test_dealer.py); without it they skip.
"""
import json
import uuid
from datetime import date
from decimal import Decimal

import pytest

import business_profiles as bp
import core
import service_invoices as si
from test_dealer import _db_url

Q1 = core.Quarter(date(2026, 1, 1), date(2026, 3, 31))
Q2 = core.Quarter(date(2026, 4, 1), date(2026, 6, 30))
DVLA = "Road tax and DVLA"


def _business(conn, scheme=0):
    core.save_business(conn, {"company_name": "Main Motors Ltd", "stagger": "MAR", "uses_margin_scheme": 1,
                              "accounting_scheme": core.ACCOUNTING_SCHEMES[scheme], "vrn": "123456789"})  # made up


@pytest.fixture
def conn(tmp_path):
    schema = f"vat_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    _business(c)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


@pytest.fixture
def invoices(conn):
    bp.ensure(conn)
    si.ensure(conn)
    return conn


def _boxes(conn, q=Q1):
    b = core.calculate_return(conn, q).boxes
    return b[4], b[7]


# ---------------------------------------------------------------- prices typed without their VAT

def test_a_price_typed_without_its_vat_is_pointed_out(conn):
    car = core.add_car(conn, "AB12CDE", "Test car", core.STANDARD, date(2026, 1, 5), "17500", "3500")
    core.update_car(conn, car, {"buyer_fee": 685.83, "buyer_fee_vat": 137.16, "assured_charge": 58.50, "assured_charge_vat": 11.70})
    said = lambda: [w for w in core.calculate_return(conn, Q1).warnings if "without their VAT" in w]  # noqa: E731
    assert len(said()) == 1 and "£3,648.86" in said()[0]
    core.update_car(conn, car, {"purchase_price": 21000, "buyer_fee": 822.99, "assured_charge": 70.20})
    assert said() == []
    assert _boxes(conn) == (Decimal("3648.86"), 18244)
    c = next(x for x in core.car_overview(conn) if x["id"] == car)
    assert (c["paid"], c["bought_for"]) == (Decimal("21893.19"), Decimal("18244.33"))


def test_a_margin_car_only_has_its_fees_checked(conn):
    car = core.add_car(conn, "AB12CDE", "Test car", core.MARGIN, date(2026, 1, 5), "5000", None)
    core.update_car(conn, car, {"buyer_fee": 300, "buyer_fee_vat": 60})
    assert core.vat_left_out(core._car(conn, car)) == 60
    core.update_car(conn, car, {"buyer_fee": 360})
    assert core.vat_left_out(core._car(conn, car)) == 0


# ---------------------------------------------------------------- VAT typed on a cost

def test_typed_vat_is_reclaimed_whatever_the_type(conn):
    core.add_expense(conn, date(2026, 1, 5), "Tax agent", "120", DVLA, vat="20")
    core.add_expense(conn, date(2026, 1, 6), "Road tax", "200", DVLA)
    assert _boxes(conn) == (20, 300)  # every cost is in Box 7, with or without VAT
    core.add_expense(conn, date(2026, 1, 7), "Tax agent refund", "60", DVLA, vat="10", refund=True)
    assert _boxes(conn) == (10, 250)


def test_typing_and_clearing_vat_on_a_saved_cost(conn):
    x = core.add_expense(conn, date(2026, 1, 5), "MOT", "60", "MOT")
    assert _boxes(conn) == (0, 60)
    core.update_expense(conn, x, {"expense_type": "MOT", "vat": 10})
    assert _boxes(conn) == (10, 50)
    core.update_expense(conn, x, {"expense_type": "MOT", "notes": "receipt kept"})  # VAT not touched
    core.set_expense_type(conn, x, DVLA)
    assert _boxes(conn) == (10, 50) and core.get_expense(conn, x)["expense_type"] == DVLA
    core.update_expense(conn, x, {"expense_type": "MOT", "vat": None})
    assert _boxes(conn) == (0, 60)


def test_one_bill_with_vat_does_not_put_vat_on_the_next(conn):
    first = core.add_transaction(conn, date(2026, 1, 5), "DVLA", "-120", core.UNCATEGORISED)
    core.update_expense(conn, first, {"expense_type": DVLA, "vat": 20})
    core.add_transaction(conn, date(2026, 2, 5), "DVLA", "-200", core.UNCATEGORISED)
    core.auto_categorise(conn)
    assert _boxes(conn) == (20, 300)


@pytest.mark.parametrize("text, kind", [
    ("Motor parts direct", None), ("MOTORWAY SERVICES", None), ("MOT test AB12", "MOT"), ("AB12-MOT", "MOT"),
    ("Accessories shop", None), ("ESSO CARDIFF", "Fuel"), ("BP CONNECT", "Fuel"), ("DVLA", DVLA)])
def test_short_words_only_match_whole_words(text, kind):
    assert core.guess_expense_type(text) == kind


# ---------------------------------------------------------------- service invoices

def _invoice(conn, day="2026-02-01", price="180", **more):
    return si.create(conn, {"customer_name": "Jane", "invoice_date": day,
                            "items": [{"desc": "Service", "price": price, "vat": True},
                                      {"desc": "MOT test", "price": "54.85"}], **more})


def _figures(conn):
    r = core.calculate_return(conn, Q1)
    pnl = core.profit_and_loss(conn, Q1)
    return r.boxes, r.warnings, pnl["other_income"], pnl["net_profit"]


def test_service_invoices_change_nothing_in_the_books(invoices):
    before = _figures(invoices)
    inv = _invoice(invoices)
    assert _figures(invoices) == before
    paid = si.add_payment(invoices, inv["id"], {"amount": "234.85", "paid_on": "2026-02-02", "method": "Bank"})
    assert paid["status"] == "paid" and _figures(invoices) == before


def test_bank_lines_once_linked_become_exclude_and_the_invoice_stays_paid(invoices):
    inv = _invoice(invoices)
    line = core.add_transaction(invoices, date(2026, 2, 3), "JANE", "234.85", core.OTHER_SALE_VAT, vat="30")
    other = core.add_transaction(invoices, date(2026, 2, 4), "SCRAP", "120", core.OTHER_SALE_VAT)
    invoices.execute("INSERT INTO service_invoice_payments (invoice_id, paid_on, amount, method, txn_id) "
                     "VALUES (?, '2026-02-03', '234.85', 'Bank', ?)", (inv["id"], line))
    assert core.calculate_return(invoices, Q1).boxes[1] == 50
    for _ in range(2):  # the second start finds nothing to do
        si.ensure(invoices)
        assert core.calculate_return(invoices, Q1).boxes[1] == 20  # only the scrap sale is left
        rows = {r["id"]: r["category"] for r in invoices.execute("SELECT id, category FROM transactions")}
        assert rows == {line: core.EXCLUDE, other: core.OTHER_SALE_VAT}
        assert si.get(invoices, inv["id"])["status"] == "paid"


# ---------------------------------------------------------------- delivery and accessories on a car invoice

CAR = {"reg": "AB12 CDE", "make_model": "Test Car", "scheme": core.MARGIN, "purchase_date": "2026-01-02",
       "purchase_price": "5000"}


def _sold(conn, scheme=core.MARGIN, day="2026-02-01", **pricing):
    """A car and its invoice, put straight in the tables (the PDF isn't what's tested here)."""
    vat = "1000" if scheme == core.STANDARD else None
    car = conn.execute("INSERT INTO cars (reg, make_model, scheme, purchase_date, purchase_price, purchase_vat, sale_date, "
                       "sale_price, sales_invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, '6200', '1')",
                       (CAR["reg"], CAR["make_model"], scheme, "2026-01-02", "6000" if vat else "5000", vat, day)).lastrowid
    inv = conn.execute("INSERT INTO invoices (invoice_no, invoice_date, vehicle_id, buyer_name, buyer_address, pricing, "
                       "created_at) VALUES ('1', ?, ?, 'Jane', '[]', ?, '2026-02-01')",
                       (day, car, json.dumps({"selling_price": 6200, **pricing}))).lastrowid
    return car, inv


@pytest.mark.parametrize("scheme, car_vat", [(core.MARGIN, 200), (core.STANDARD, Decimal("1033.33"))])
def test_extras_are_counted_once_whatever_the_car_scheme(conn, scheme, car_vat):
    _sold(conn, scheme)
    base, pnl = core.calculate_return(conn, Q1).boxes, core.profit_and_loss(conn, Q1)
    assert base[1] == car_vat
    conn.execute("UPDATE invoices SET pricing = ?", (json.dumps({"selling_price": 6200, "delivery": 120, "accessories": 60}),))
    r = core.calculate_return(conn, Q1)
    assert (r.boxes[1] - base[1], r.boxes[5] - base[5], r.boxes[6] - base[6]) == (30, 30, 150)
    assert (r.boxes[4], r.boxes[7]) == (base[4], base[7])
    assert core.profit_and_loss(conn, Q1)["net_profit"] - pnl["net_profit"] == 150
    assert not any("counted twice" in w or "also charges" in w for w in r.warnings)
    assert sorted(d["label"] for d in r.detail if d["box"] == 1 and "(invoice 1)" in d["label"]) == [
        "AB12 CDE accessories (invoice 1)", "AB12 CDE delivery (invoice 1)"]


def test_report_agrees_with_the_return(conn):
    _sold(conn, delivery=120)
    period = core.Period(id="x", kind="custom", label="Q1", start=Q1.start, end=Q1.end)
    total = core.report(conn, period, "month", date(2026, 6, 1))["total"]
    assert (total["other_income"], total["vat_charged"]) == (100, 220)
    assert total["net_profit"] == core.profit_and_loss(conn, Q1)["net_profit"]


def test_void_invoice_and_later_quarter_count_nothing(conn):
    _, inv = _sold(conn, delivery=120)
    assert core.invoice_extras(conn) and core.calculate_return(conn, Q2).boxes[1] == 0
    conn.execute("UPDATE invoices SET void = 1 WHERE id = ?", (inv,))
    assert core.invoice_extras(conn) == []


def test_a_returned_car_takes_its_extras_back_in_the_credit_notes_quarter(conn):
    car, inv = _sold(conn, delivery=120)
    before = core.calculate_return(conn, Q1).boxes
    conn.execute("INSERT INTO credit_notes (credit_no, invoice_id, car_id, credit_date, kind, amount, car_amount, vat, "
                 "sale_date, sale_price, sale_vat) VALUES ('CN-0001', ?, ?, '2026-04-10', 'return', '6320', '6200', '200', "
                 "'2026-02-01', '6200', '200')", (inv, car))
    conn.execute("UPDATE cars SET sale_date = NULL, sale_price = NULL, sales_invoice_no = NULL")
    assert core.calculate_return(conn, Q1).boxes == before
    b = core.calculate_return(conn, Q2).boxes
    assert (b[1], b[6]) == (-220, -6100)  # car 200 + delivery 20; 6000 + 100


def test_no_vat_on_extras_before_registration(conn):
    _sold(conn, day="2026-02-01", delivery=120)
    core.save_business(conn, {**core.get_business(conn), "vat_reg_date": "2026-03-01"})
    assert core.calculate_return(conn, Q1).boxes[1] == 0
    assert core.profit_and_loss(conn, Q1)["other_income"] == 120


def test_a_possible_double_count_and_warranty_are_pointed_out(conn):
    _sold(conn, delivery=120, warranty=300)
    core.add_transaction(conn, date(2026, 2, 2), "Delivery", "120", core.OTHER_SALE_VAT)
    w = core.calculate_return(conn, Q1).warnings
    assert any("counted twice" in x and "\u00a320.00" in x for x in w)
    assert any("warranty \u00a3300.00" in x and "delivery" not in x for x in w)
