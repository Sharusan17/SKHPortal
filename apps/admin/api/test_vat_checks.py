"""Tests for VAT typed on a cost that normally has none, and service invoices missing from a return.

Run from apps/admin/api with: python -m pytest test_vat_checks.py -q
They need DEALER_TEST_DATABASE_URL (see test_dealer.py); without it they skip.
"""
import uuid
from datetime import date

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


def _missing(conn, q=Q1):
    return [w for w in core.calculate_return(conn, q).warnings if w.startswith("Service invoice")]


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


# ---------------------------------------------------------------- service invoices

def _invoice(conn, day="2026-02-01", price="180", **more):
    return si.create(conn, {"customer_name": "Jane", "invoice_date": day,
                            "items": [{"desc": "Service", "price": price, "vat": True},
                                      {"desc": "MOT test", "price": "54.85"}], **more})


def test_unpaid_and_cash_invoices_are_listed_without_changing_figures(invoices):
    inv = _invoice(invoices)
    (w,) = _missing(invoices)
    assert "S-0001" in w and "£30.00" in w
    si.add_payment(invoices, inv["id"], {"amount": "234.85", "paid_on": "2026-02-02"})
    assert len(_missing(invoices)) == 1  # cash marks it paid, but its VAT is still missing
    assert core.calculate_return(invoices, Q1).boxes[1] == 0
    assert _missing(invoices, Q2) == []


def test_bank_payment_clears_it_and_a_late_one_stays_listed(invoices):
    a, b = _invoice(invoices), _invoice(invoices, "2026-03-30")
    for inv, day in ((a, date(2026, 2, 3)), (b, date(2026, 4, 5))):
        si.link_bank(invoices, inv["id"], core.add_transaction(invoices, day, "JANE", "234.85"))
    (w,) = _missing(invoices)
    assert "S-0002" in w
    assert (core.calculate_return(invoices, Q1).boxes[1], core.calculate_return(invoices, Q2).boxes[1]) == (30, 30)


def test_part_payments_that_add_up_are_not_listed(invoices):
    inv = _invoice(invoices, price="100")
    for amount in ("50.00", "50.00", "54.85"):
        si.link_bank(invoices, inv["id"], core.add_transaction(invoices, date(2026, 2, 3), "JANE", amount))
    assert _missing(invoices) == []


def test_cash_accounting_only_lists_payments_by_hand(invoices):
    _business(invoices, scheme=1)
    inv = _invoice(invoices)
    assert _missing(invoices) == []  # not due until it's paid
    si.add_payment(invoices, inv["id"], {"amount": "234.85", "paid_on": "2026-04-02"})
    assert _missing(invoices) == [] and len(_missing(invoices, Q2)) == 1


def test_void_no_vat_and_other_business_invoices_are_not_listed(invoices):
    si.void(invoices, _invoice(invoices)["id"])
    si.create(invoices, {"customer_name": "Bob", "invoice_date": "2026-02-01", "items": [{"desc": "MOT", "price": "54.85"}]})
    other = bp.create(invoices, {"name": "Other Motors Ltd", "address": "1 Road", "prefix": "OM", "confirm": True})
    inv = _invoice(invoices)
    invoices.execute("UPDATE service_invoices SET business_id = ? WHERE id = ?", (other["id"], inv["id"]))
    assert _missing(invoices) == []
