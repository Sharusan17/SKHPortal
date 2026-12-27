"""Tests for service_invoices.py. Run from apps/admin/api with: python -m pytest test_service_invoices.py -q

The database tests need DEALER_TEST_DATABASE_URL (see test_investments.py); without it they skip.
"""
import io
import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi import FastAPI

import business_profiles as bp
import core
import service_invoice_pdf
import service_invoices as si
import users
from test_investments import _db_url

SELLER = {"name": "SKH Prestige Motors Ltd", "phone": "01234 567890", "email": "info@example.com",
          "vat_no": "123 4567 89", "address_line": "Street, Town", "company_no": "12345678",
          "sort_code": "00-00-00", "account_no": "00000000"}

# The main business in the test database (made up).
BIZ = {"company_name": "Main Motors Ltd", "stagger": "MAR", "accounting_scheme": core.ACCOUNTING_SCHEMES[0],
       "uses_margin_scheme": 1}


def _lines():
    return [{"desc": "Full service", "qty": 1, "price": "180", "vat": True},
            {"desc": "MOT test", "qty": "1", "price": "54.85", "vat": False},
            {"desc": "Wiper blades", "qty": 2, "price": "12.50", "vat": True}]


def test_line_values_vat_only_on_vat_lines():
    items = si._clean_items(_lines())
    v = si.line_values(items)
    assert v["total"] == Decimal("259.85")
    assert v["vat"] == Decimal("34.17")  # (180 + 25) / 6
    assert v["net"] == Decimal("225.68")


def test_labour_parts_and_vat_breakdown():
    items = si._clean_items([{"desc": "Service labour", "price": "204", "vat": True},
                             {"desc": "Oil filter", "price": "12", "qty": 2, "vat": True, "type": "parts"},
                             {"desc": "MOT test", "price": "54.85"}])
    v = si.line_values(items)
    sp = si.split_values(items)
    assert sp["labour"] == "224.85"  # 170 ex VAT + the no-VAT MOT
    assert Decimal(sp["labour"]) + Decimal(sp["parts"]) == v["net"]
    assert sp["rates"] == [{"rate": "20.00%", "net": "190.00", "vat": "38.00"},
                           {"rate": "0.00%", "net": "54.85", "vat": "0.00"}]


def test_clean_items_tidies_and_refuses():
    items = si._clean_items([{"desc": "  Oil  ", "qty": "100", "price": "£1,200.5", "vat": 1}])
    assert items == [{"desc": "Oil", "qty": "100", "price": "1200.50", "vat": True, "type": "labour"}]
    for bad in ([], None, [{"desc": "", "price": 1}], [{"desc": "x", "price": "-1"}], [{"desc": "x", "qty": 0, "price": 1}],
                [{"desc": "x", "price": "NaN"}], [{"desc": "x", "price": 1}] * (si.MAX_LINES + 1)):
        with pytest.raises(ValueError):
            si._clean_items(bad)


def test_clean_needs_a_name_and_a_kind():
    base = {"customer_name": "Jane", "items": _lines(), "kind": "mot", "reg": " ab12  cde ",
            "customer_address": "1 High St\n\nMK9 1AA"}
    row = si._clean(base)
    assert row["reg"] == "AB12 CDE" and row["kind"] == "mot"
    assert row["customer_address"] == '["1 High St", "MK9 1AA"]'
    for bad in ({**base, "customer_name": " "}, {**base, "kind": "tyres"}):
        with pytest.raises(ValueError):
            si._clean(bad)


def test_vat_for_a_payment_is_its_share():
    inv = {"total": "259.85", "vat": "34.17"}
    assert si._vat_for(inv, Decimal("259.85")) == Decimal("34.17")
    assert si._vat_for(inv, Decimal("100")) == Decimal("13.15")
    assert si._vat_for(inv, Decimal("500")) == Decimal("34.17")  # never more than the invoice's VAT
    assert si._vat_for({"total": "54.85", "vat": "0.00"}, Decimal("54.85")) == 0


@pytest.mark.parametrize("style", service_invoice_pdf.STYLES)
def test_pdf_builds_in_every_style(style):
    items = si._clean_items(_lines())
    v = si.line_values(items)
    d = {"invoice_no": "S-0001", "invoice_date_uk": "06/12/2026", "kind_label": "MOT", "customer_name": "Jane",
         "customer_address": ["1 High St"], "customer_phone": "", "customer_email": "", "reg": "AB12 CDE",
         "make_model": "Audi RS Q8", "mileage": "10519", "vin": "WUAZZZF15PD054725",
         "engine_no": "DHUB040410", "job_no": "38379", "customer_ref": "ESS002", "seller_address": ["Unit 7", "Harlow"],
         **si.split_values(items), "items": items, "notes": "Advisory: tyres", "total": str(v["total"]),
         "vat": str(v["vat"]), "net": str(v["net"]), "paid": "0.00", "owed": str(v["total"]), "seller": SELLER,
         "style": style, "colour": "#B3261E", "sample": True}
    buf = io.BytesIO()
    service_invoice_pdf.build(d, buf)
    assert buf.getvalue().startswith(b"%PDF")


def test_routes_and_who_can_use_them():
    app = FastAPI()

    def fake_db():
        yield None

    si.register(app, fake_db)
    paths = {r.path for r in app.routes}
    for p in ("/api/dealer/service-invoices", "/api/dealer/service-invoices/{invoice_id}",
              "/api/dealer/service-invoices/{invoice_id}/pdf", "/api/service-invoices/bank-links",
              "/api/service-invoices/{invoice_id}/bank/{txn_id}", "/api/service-invoices/bank/{txn_id}"):
        assert p in paths, p
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/service-invoices", perms) == ("allow", "")
    assert users.decide(user, "POST", "/api/dealer/service-invoices", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/service-invoices/bank-links", perms)[0] == "deny"
    assert users.decide(user, "POST", "/api/service-invoices/1/bank/2", perms)[0] == "deny"


# ---------------------------------------------------------------- database

@pytest.fixture
def conn(tmp_path):
    schema = f"svcinv_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    bp.ensure(c)
    si.ensure(c)
    core.save_business(c, {**BIZ, "vrn": "123456789"})  # made up; needed to charge VAT
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


def test_create_number_pay_from_bank_and_unlink(conn):
    a = si.create(conn, {"customer_name": "Jane", "items": _lines(), "kind": "service"})
    b = si.create(conn, {"customer_name": "Bob", "items": [{"desc": "MOT test", "price": "54.85"}], "kind": "mot"})
    assert (a["invoice_no"], b["invoice_no"]) == ("S-0001", "S-0002")
    assert a["total"] == "259.85" and a["status"] == "unpaid"

    tid = core.add_transaction(conn, date(2026, 12, 6), "JANE DRIVER", "259.85", core.UNCATEGORISED)
    paid = si.link_bank(conn, a["id"], tid)
    assert paid["status"] == "paid" and paid["owed"] == "0.00"
    t = conn.execute("SELECT category, vat, vat_manual FROM transactions WHERE id = ?", (tid,)).fetchone()
    assert (t["category"], t["vat"], t["vat_manual"]) == (core.OTHER_SALE_VAT, "34.17", 1)
    with pytest.raises(ValueError):
        si.link_bank(conn, b["id"], tid)  # already pays one
    with pytest.raises(ValueError):
        si.void(conn, a["id"])  # has a payment

    # changing the lines puts the new VAT on the linked bank line
    si.update(conn, a["id"], {"items": [{"desc": "Full service", "price": "259.85", "vat": True}]})
    assert conn.execute("SELECT vat FROM transactions WHERE id = ?", (tid,)).fetchone()["vat"] == "43.31"

    back = si.unlink_bank(conn, tid)
    assert back["status"] == "unpaid"
    t = conn.execute("SELECT category, vat FROM transactions WHERE id = ?", (tid,)).fetchone()
    assert (t["category"], t["vat"]) == (core.UNCATEGORISED, "0.00")

    # an MOT-only invoice paid from the bank is an Other sale with no VAT
    tid2 = core.add_transaction(conn, date(2026, 12, 7), "BOB", "54.85", core.UNCATEGORISED)
    si.link_bank(conn, b["id"], tid2)
    assert conn.execute("SELECT category FROM transactions WHERE id = ?", (tid2,)).fetchone()["category"] == \
        core.OTHER_SALE_NO_VAT

    out = core.add_transaction(conn, date(2026, 12, 8), "FUEL", "-40.00", core.EXPENSE_NO_VAT)
    with pytest.raises(ValueError):
        si.link_bank(conn, a["id"], out)  # money out


def test_no_vat_number_means_no_vat_lines(conn):
    core.save_business(conn, {**BIZ, "vrn": ""})
    with pytest.raises(ValueError, match="no VAT number"):
        si.create(conn, {"customer_name": "Jane", "items": _lines()})


def test_cash_payment_and_void(conn):
    inv = si.create(conn, {"customer_name": "Jane", "items": _lines()})
    part = si.add_payment(conn, inv["id"], {"amount": "100", "method": "Cash"})
    assert part["status"] == "part_paid" and part["owed"] == "159.85"
    si.remove_payment(conn, part["payments"][0]["id"])
    assert si.void(conn, inv["id"])["status"] == "void"
    with pytest.raises(ValueError):
        si.update(conn, inv["id"], {"notes": "x"})
    data, name = si.pdf_bytes(conn, inv["id"])
    assert data.startswith(b"%PDF") and name.startswith("S-0001")


def test_invoices_from_another_business(conn):
    with pytest.raises(ValueError):  # must confirm it's a real business they run
        bp.create(conn, {"name": "Other Motors Ltd", "address": "1 Road", "prefix": "OM"})
    with pytest.raises(ValueError):  # a made-up VAT number
        bp.create(conn, {"name": "Other Motors Ltd", "address": "1 Road", "prefix": "OM", "vat_no": "123456789",
                         "confirm": True})
    other = bp.create(conn, {"name": "Other Motors Ltd", "address": "1 Road\nTown", "prefix": "om", "confirm": True})
    assert other["prefix"] == "OM" and not other["vat_registered"]
    with pytest.raises(ValueError):  # prefix taken
        bp.create(conn, {"name": "Third Ltd", "address": "2 Road", "prefix": "OM", "confirm": True})

    a = si.create(conn, {"customer_name": "Jane", "items": [{"desc": "Labour", "price": "50"}],
                         "business_id": other["id"]})
    b = si.create(conn, {"customer_name": "Bob", "items": _lines()})
    assert a["invoice_no"] == "OM-0001" and b["invoice_no"] == "S-0001"
    assert a["business_name"] == "Other Motors Ltd" and not a["main_business"] and b["main_business"]
    with pytest.raises(ValueError):  # not VAT registered, so no VAT lines
        si.create(conn, {"customer_name": "Jane", "items": _lines(), "business_id": other["id"]})

    tid = core.add_transaction(conn, date(2026, 12, 6), "JANE", "50.00", core.UNCATEGORISED)
    with pytest.raises(ValueError):  # another company's money isn't in this bank account
        si.link_bank(conn, a["id"], tid)
    assert [i["id"] for i in si.bank_links(conn)["open"]] == [b["id"]]
    with pytest.raises(ValueError):  # has invoices, stays on record
        bp.delete(conn, other["id"])
    data, _ = si.pdf_bytes(conn, a["id"])
    assert data.startswith(b"%PDF")


def test_business_profile_routes_are_admin_only():
    app = FastAPI()

    def fake_db():
        yield None

    bp.register(app, fake_db)
    paths = {r.path for r in app.routes}
    assert {"/api/business-profiles", "/api/business-profiles/{profile_id}", "/api/business-profiles/{profile_id}/logo",
            "/api/dealer/business-profiles"} <= paths
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/business-profiles", perms) == ("allow", "")
    for method, path in (("GET", "/api/business-profiles"), ("POST", "/api/business-profiles"),
                         ("PATCH", "/api/business-profiles/2"), ("POST", "/api/business-profiles/2/logo"),
                         ("GET", "/api/business-profiles/2/preview")):
        assert users.decide(user, method, path, perms) == ("allow", ""), path
        assert users.decide(user, method, path, {**perms, "dealer": False})[0] == "deny", path


def test_template_is_kept_and_previewable_by_users():
    row = si._clean({"customer_name": "Jane", "items": _lines(), "style": "modern"})
    assert row["style"] == "modern"
    assert si._clean({"customer_name": "Jane", "items": _lines(), "style": "fancy"})["style"] is None
    assert "modern" in service_invoice_pdf.STYLES and "modern" in bp.STYLES
    app = FastAPI()

    def fake_db():
        yield None

    si.register(app, fake_db)
    assert "/api/dealer/service-invoices/preview" in {r.path for r in app.routes}
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/service-invoices/preview", perms) == ("allow", "")
