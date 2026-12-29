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


def _jo(app, admin, key):
    r = admin.post("/admin/api/users", json={"first_name": "Jo", "last_name": "O'Neil <b>", "email": f"jo@{key}.test", "role": "user", "password": "long enough 1"})
    assert r.status_code < 300, r.text
    jo = TestClient(app, base_url=str(admin.base_url))
    assert jo.post("/admin/api/auth/login", json={"email": f"jo@{key}.test", "password": "long enough 1"}).status_code == 200
    jo.headers["X-Business"] = key
    return jo


def _sign(c):
    return c.get("/admin/api/auth/me").json()["user"]["signature"]


@needs_db
def test_everyone_at_skh_writes_their_own_signature_the_owner_too(both):  # noqa: F811
    app, skh, ace, _ = both
    assert _sign(skh) == ""
    jo = _jo(app, skh, "skh")
    assert skh.post("/admin/api/me/signature", json={"signature": "The Owner\r\nSKH \n"}).json()["signature"] == "The Owner\nSKH"
    assert jo.post("/admin/api/me/signature", json={"signature": "Jo\nSales; 07700 900123"}).status_code == 200  # no approval
    assert (_sign(skh), _sign(jo)) == ("The Owner\nSKH", "Jo\nSales; 07700 900123")
    assert jo.post("/admin/api/me/signature", json={"signature": "x" * 601}).status_code == 400
    assert jo.get("/admin/api/me/signature").json() == {"html": ""}
    skh.post("/admin/api/me/signature", json={"signature": ""})
    assert _sign(skh) == "" and _sign(jo)
    assert TestClient(app).post("/admin/api/me/signature", json={"signature": "x"}).status_code == 401


@needs_db
def test_everyone_at_ace_gets_the_same_signature_with_their_own_name(both):  # noqa: F811
    app, _, ace, _ = both
    jo = _jo(app, ace, "ace")
    assert _sign(jo).startswith("Kind Regards,\n\nJo O'Neil <b>\nSales Team\n\nEmail: ")
    assert _sign(ace).split("\n")[2] == "ACE Prestige Motors"  # the owner's name isn't filled in: never "Owner"
    shown = jo.get("/admin/api/me/signature").json()["html"]
    assert "Jo O&#x27;Neil &lt;b&gt;<br><b>Sales Team</b>" in shown and 'src="data:image/png;base64,' in shown
    assert jo.post("/admin/api/me/signature", json={"signature": "Mine"}).status_code == 400
    who = next(u for u in ace.get("/admin/api/users").json()["users"] if u["email"] == "jo@ace.test")
    assert ace.patch(f"/admin/api/users/{who['id']}", json={"first_name": "Joanna", "last_name": "Sample"}).status_code == 200
    assert _sign(jo).split("\n")[2] == "Joanna Sample"


def test_the_table_is_safe_to_make_twice(conn):  # noqa: F811
    users.ensure(conn), users.ensure(conn)
    assert users.set_signature(conn, " Jo@X.test ", "Jo") == users.signature(conn, "jo@x.test") == "Jo"
