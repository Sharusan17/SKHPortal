"""The search at the top of every page, customers found by a reserved car's reg, and email signatures."""
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

import core
import jobs
import users
from test_dealer import _car, _invoice
from test_jobs import JO, conn  # noqa: F401 (fixture)
from test_site_info import both, clean_env, db, env, needs_db  # noqa: F401 (fixtures)
from test_web_inbox import conn as inbox_conn  # noqa: F401 (fixture)


@pytest.fixture
def ace(conn):  # noqa: F811
    conn.biz = replace(conn.biz, key="ace")
    return conn


def _found(conn, q):
    return {g["key"]: [i["title"] for i in g["items"]] for g in jobs.search(conn, q)["groups"]}


def _lead(conn, car_id, **more):
    return jobs.lead_create(conn, {"car_id": car_id, "name": "Ann Sample", "phone": "07700 900123", "source": "Phone", **more}, JO)


def test_a_reg_finds_the_car_and_who_reserved_it(ace):
    car = _car(ace, reg="AB12 CDE", sold=False)
    _lead(ace, car, status="reserved")
    for q in ("ab12cde", "AB12 CDE", "b12 c"):
        assert _found(ace, q) == {"cars": ["Ford Focus"], "leads": ["Ann Sample"]}, q
    lead = next(g for g in jobs.search(ace, "ab12cde")["groups"] if g["key"] == "leads")["items"][0]
    person = jobs.people(ace)[0]
    assert lead["tag"] == "Reserved" and lead["href"] == f"/admin/customer/{person['id']}"
    # On the Customers page they're found by that reg, but haven't bought anything.
    assert person["lead_cars"] == [{"car_id": car, "reg": "AB12 CDE", "make_model": "Ford Focus", "status": "Reserved", "open": True}]
    assert person["cars"] == [] and person["bought"] is False


def test_names_phones_emails_and_invoice_numbers(ace):
    car = _car(ace)
    _invoice(ace, car, number="1042", phone="+44 (0)7700 900456")
    for q in ("jane d", "JANE@example", "07700 900456", "+44 7700 900456", "900456"):
        assert _found(ace, q) == {"customers": ["Jane Doe"], "invoices": ["Invoice 1042"]}, q
    assert _found(ace, "1042") == {"invoices": ["Invoice 1042"]}
    assert _found(ace, "a") == _found(ace, " ") == _found(ace, "zzzz") == {}


def test_a_car_they_went_on_to_buy_is_not_listed_twice(ace):
    car = _car(ace, sold=False)
    _lead(ace, car, name="Jane Doe", email="jane@example.com")
    _invoice(ace, car)
    p = jobs.people(ace)[0]
    assert p["bought"] and p["lead_cars"] == []


def test_only_the_first_few_are_sent(ace):
    for i in range(8):
        core.add_car(ace, f"AA{i}0 AAA", "Audi A3")
    g = jobs.search(ace, "audi")["groups"][0]
    assert g["total"] == 8 and len(g["items"]) == jobs.FOUND


def test_skh_has_no_leads_or_customer_pages(conn):  # noqa: F811
    assert conn.biz.key == "skh"
    car = _car(conn)
    _invoice(conn, car)
    got = {g["key"]: g["items"][0]["href"] for g in jobs.search(conn, "ab12 cde")["groups"]}
    import dealer
    assert got == {"cars": f"/admin/car/{car}", "customers": f"/admin/customers?c={dealer.customer_list(conn)[0]['id']}",
                   "invoices": got["invoices"]}


@needs_db
def test_everyone_has_their_own_signature_the_owner_too(both):  # noqa: F811
    app, skh, ace, _ = both
    sign = lambda c: c.get("/admin/api/auth/me").json()["user"]["signature"]  # noqa: E731
    assert sign(ace) == ""
    r = ace.post("/admin/api/users", json={"first_name": "Jo", "email": "jo@x.test", "role": "user", "password": "long enough 1"})
    assert r.status_code < 300, r.text
    jo = TestClient(app, base_url=str(ace.base_url))
    assert jo.post("/admin/api/auth/login", json={"email": "jo@x.test", "password": "long enough 1"}).status_code == 200
    jo.headers["X-Business"] = "ace"
    assert ace.post("/admin/api/me/signature", json={"signature": "The Owner\r\nACE \n"}).json()["signature"] == "The Owner\nACE"
    assert jo.post("/admin/api/me/signature", json={"signature": "Jo\nSales; 07700 900123"}).status_code == 200  # no approval
    assert (sign(ace), sign(jo), sign(skh)) == ("The Owner\nACE", "Jo\nSales; 07700 900123", "")
    assert jo.post("/admin/api/me/signature", json={"signature": "x" * 601}).status_code == 400
    assert jo.get("/admin/api/dealer/search?q=jo").status_code == 200
    ace.post("/admin/api/me/signature", json={"signature": ""})
    assert sign(ace) == "" and sign(jo)
    assert TestClient(app).post("/admin/api/me/signature", json={"signature": "x"}).status_code == 401


def test_the_table_is_safe_to_make_twice(conn):  # noqa: F811
    users.ensure(conn), users.ensure(conn)
    assert users.set_signature(conn, " Jo@X.test ", "Jo") == users.signature(conn, "jo@x.test") == "Jo"
