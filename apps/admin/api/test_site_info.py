"""One admin for two businesses: who signs in decides which one opens, and nothing crosses over."""
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import psycopg
import pytest
from fastapi.testclient import TestClient

import auth as admin_auth
import core
import server
import site_info as site
import site_settings

URL = os.environ.get("DEALER_TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not URL, reason="needs DEALER_TEST_DATABASE_URL")
SKH, ACE = ("skh@test.local", "local-test-skh"), ("ace@test.local", "local-test-ace")


@pytest.fixture(autouse=True)
def clean_env(monkeypatch, tmp_path_factory):
    for k in ("BUSINESS", "ACE_URL", "ADMIN_DB_SCHEMA", "WEBSITE_SCHEMA", "COOKIE_SECURE"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr(core, "DATA_DIR", tmp_path_factory.getbasetemp() / "files")


# ---------------------------------------------------------------- names and links

def test_before_ace_has_its_domain_its_pages_stay_with_skh():
    assert site.look(site.SKH) == "prestige" and site.website_path(site.SKH, "/stock/a") == "/prestige/stock/a"
    assert site.info(site.SKH)["reply_name"] == "ACE Prestige Motors"
    assert site.website_path(site.ACE, "/stock/a") == "/ace-preview/stock/a"


def test_once_ace_has_its_domain_each_runs_its_own_website(monkeypatch):
    monkeypatch.setenv("ACE_URL", "https://ace.example/")
    assert site.website_path(site.SKH, "/stock/a") == "/stock/a"
    assert site.website_path(site.ACE, "/stock/a") == "https://ace.example/stock/a"
    assert (site.info(site.SKH)["reply_name"], site.info(site.ACE)["reply_name"]) == ("SKH Inc", "ACE Prestige Motors")
    assert (site.preview_path(site.SKH), site.preview_path(site.ACE)) == ("/skh-preview", "/ace-preview")


# ---------------------------------------------------------------- database

def _new_db():
    """A brand new, empty database. Slow to make, so most tests share one (`db`)."""
    name = f"portal_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(f'CREATE DATABASE "{name}"')
    yield URL.rsplit("/", 1)[0] + "/" + name
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(f'DROP DATABASE "{name}" WITH (FORCE)')


new_db = pytest.fixture(_new_db)
db = pytest.fixture(_new_db, scope="module")


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(admin_auth, "ITERATIONS", 1000)  # quick hashes, tests only
    for key, (email, pw) in (("", SKH), ("ACE_", ACE)):
        monkeypatch.setenv(f"{key}ADMIN_EMAIL", email)
        monkeypatch.setenv(f"{key}ADMIN_PASSWORD_HASH", admin_auth.hash_password(pw))
    monkeypatch.setenv("SESSION_SECRET", "for-tests-only-" * 3)


def sign_in(app, who, key):
    c = TestClient(app)
    r = c.post("/admin/api/auth/login", json={"email": who[0], "password": who[1]})
    assert r.status_code == 200 and r.json()["business"] == key, r.text
    c.headers["X-Business"] = key
    return c


@pytest.fixture
def both(db, env):
    app = server.build_app(db)
    return app, sign_in(app, SKH, "skh"), sign_in(app, ACE, "ace"), db


def cars(c):
    """What this login sees in its stock book: reg and price paid."""
    r = c.get("/admin/api/cars")
    assert r.status_code == 200, r.text
    return {x["reg"]: float(x["purchase_price"]) for x in r.json()}


CAR = {"reg": "AB12 CDE", "make_model": "Audi A3", "purchase_date": "2026-01-05", "purchase_price": 5000}


@needs_db
def test_the_login_decides_and_the_same_reg_can_be_in_both(both):
    app, skh, ace, _ = both
    assert TestClient(app).get("/admin/api/auth/me").json()["site"] == {"title": "DealerPortal"}
    assert skh.get("/admin/api/auth/me").json()["site"]["title"] == "SKH Admin"
    assert ace.get("/admin/api/auth/me").json()["site"]["title"] == "ACE Admin"
    for c, price in ((skh, 5000), (ace, 7000)):
        r = c.post("/admin/api/cars", json={**CAR, "purchase_price": price})
        assert r.status_code < 300, r.text

    assert cars(skh)["AB12 CDE"] == 5000 and cars(ace)["AB12 CDE"] == 7000
    with ThreadPoolExecutor(8) as ex:  # many at once, to both
        jobs = [(want, ex.submit(cars, c)) for _ in range(20) for c, want in ((skh, 5000), (ace, 7000))]
        assert all(j.result()["AB12 CDE"] == want for want, j in jobs)


@needs_db
def test_one_business_login_is_no_good_for_the_other(both):
    app, skh, ace, _ = both
    for email, pw in ((SKH[0], ACE[1]), (ACE[0], SKH[1])):
        assert TestClient(app).post("/admin/api/auth/login", json={"email": email, "password": pw}).status_code == 401
    # A cookie re-labelled with the other owner's email doesn't verify, and SKH's secret can't sign for ACE.
    forged = admin_auth.Auth().make_session(ACE[0])
    c = TestClient(app, cookies={admin_auth.COOKIE: forged})
    assert c.get("/admin/api/stock").status_code == 401
    assert TestClient(app).get("/admin/api/stock").status_code == 401


def test_each_address_belongs_to_one_business(monkeypatch):
    assert site.only_business("www.skhinc.example") is None  # before ACE has its domain
    monkeypatch.setenv("ACE_URL", "https://www.ace.example")
    assert {site.only_business(h) for h in ("ace.example", "WWW.ACE.example:443")} == {"ace"}
    assert {site.only_business(h) for h in ("skh.example", "notace.example", "ace.example.evil.test")} == {"skh"}
    assert site.only_business("") is None  # not through the website, such as a health check
    assert (site.admin_address(site.ACE), site.admin_address(site.SKH)) == ("ace.example/admin", "skhinc.co.uk/admin")


@needs_db
def test_each_address_takes_only_its_own_login(both, monkeypatch):
    app, skh, ace, _ = both
    monkeypatch.setenv("ACE_URL", "https://www.ace.example")
    at = lambda host, cookies=None: TestClient(app, cookies=cookies, headers={"X-Forwarded-Host": host} if host else {})
    login = lambda c, who: c.post("/admin/api/auth/login", json={"email": who[0], "password": who[1]})
    door = next(r.app for r in app.routes if isinstance(getattr(r, "app", None), server.Portal)).door
    A = (ACE, "ace", dict(ace.cookies), "ACE Prestige Motors", "ace.example/admin")
    S = (SKH, "skh", dict(skh.cookies), "SKH Inc", "skhinc.co.uk/admin")
    for host, mine, other in (("www.ace.example", A, S), ("ACE.example:443", A, S), ("www.skhinc.example", S, A),
                              ("ace.example.evil.test", S, A)):
        c = at(host)
        assert c.get("/admin/api/auth/me").json()["site"] == {"title": f"{mine[1].upper()} Admin", "business": mine[1]}
        assert login(c, mine[0]).json()["business"] == mine[1] and c.get("/admin/api/cars").status_code == 200
        c, before = at(host), sum(map(len, door._fails.values()))
        r = login(c, other[0])
        assert r.status_code == 403 and "set-cookie" not in r.headers
        assert r.json()["detail"] == f"This page is only for {mine[3]}. {other[3]} signs in at {other[4]}."
        assert sum(map(len, door._fails.values())) == before  # not counted as a wrong password
        c = at(host, other[2])  # the other one's session is no good here either
        me = c.get("/admin/api/auth/me").json()
        assert not me["signed_in"] and me["site"]["business"] == mine[1]
        assert c.get("/admin/api/cars").status_code == 401 and c.post("/admin/api/cars", json=CAR).status_code == 401
        assert login(at(host), (mine[0][0], "wrong-password")).status_code == 401
    for who, key in ((SKH, "skh"), (ACE, "ace")):  # straight to the admin, not through the website: the login decides
        assert login(at(""), who).json()["business"] == key
    monkeypatch.delenv("ACE_URL")  # no domain of its own: one address for both again
    assert at("www.ace.example").get("/admin/api/auth/me").json()["site"] == {"title": "DealerPortal"}
    for who, key in ((SKH, "skh"), (ACE, "ace")):
        assert login(at("www.ace.example"), who).json()["business"] == key


@needs_db
def test_a_tab_left_open_as_the_other_business_cannot_save(both):
    _, skh, ace, _ = both
    ace.headers["X-Business"] = "skh"  # the tab still shows SKH, the browser is now signed in as ACE
    car = {**CAR, "reg": "TAB 1"}
    r = ace.post("/admin/api/cars", json=car)
    assert r.status_code == 409 and r.json()["business"] == "ace"
    del ace.headers["X-Business"]  # a page from before there were two businesses
    assert ace.post("/admin/api/cars", json=car).status_code == 409
    ace.headers["X-Business"] = "ace"
    assert "TAB 1" not in cars(ace)
    del skh.headers["X-Business"]
    assert skh.post("/admin/api/cars", json=car).status_code < 300 and "TAB 1" in cars(skh)


@needs_db
def test_people_and_approvals_stay_in_their_business(both):
    app, skh, ace, _ = both
    person = {"first_name": "Sam", "email": "sam@test.local", "password": "sam-password"}
    assert skh.post("/admin/api/users", json=person).status_code == 200
    r = ace.post("/admin/api/users", json=person)
    assert r.status_code == 400 and "SKH Inc" in r.json()["detail"]
    assert ace.post("/admin/api/users", json={**person, "email": SKH[0]}).status_code == 400
    assert ace.post("/admin/api/users", json={**person, "email": "ali@test.local"}).status_code == 200
    for admin, other, email, key in ((skh, ace, "sam@test.local", "skh"), (ace, skh, "ali@test.local", "ace")):
        c = sign_in(app, (email, "sam-password"), key)
        before = len(other.get("/admin/api/approvals").json())
        assert c.post("/admin/api/cars", json={**CAR, "reg": f"{key.upper()}1 AAA"}).status_code == 200
        assert f"{key.upper()}1 AAA" in cars(admin) and f"{key.upper()}1 AAA" not in cars(other)
        r = c.post("/admin/api/expenses", json={"date": "2026-01-15", "description": "Fuel", "amount": 20, "expense_type": "Parts"})
        assert r.status_code == 202
        assert len(other.get("/admin/api/approvals").json()) == before
        assert admin.post(f"/admin/api/approvals/{r.json()['request']['id']}/approve").status_code == 200


@needs_db
@pytest.mark.parametrize("order", [("skh", "ace"), ("ace", "skh")])
def test_each_keeps_its_own_logo(both, order):
    import io
    from PIL import Image
    _, skh, ace, _ = both
    clients = {"skh": skh, "ace": ace}
    for key, colour in zip(order, ("red", "blue")):
        buf = io.BytesIO()
        Image.new("RGB", (300, 120), colour).save(buf, "PNG")
        assert clients[key].post("/admin/api/logo", files={"file": ("l.png", buf.getvalue())}).status_code == 200
    seen = {}
    for key, c in clients.items():
        im = Image.open(io.BytesIO(c.get("/admin/api/logo").content)).convert("RGB")
        seen[key] = im.getpixel((im.width // 2, im.height // 2))
    assert seen[order[0]][0] > 200 and seen[order[1]][2] > 200


@needs_db
def test_website_photo_addresses_name_the_business(both):
    app, *_ = both
    c = TestClient(app)
    for path in ("/admin/api/public/photos/1/full", "/admin/api/public/ace/photos/1/full", "/admin/api/public/nope/photos/1/full"):
        assert c.get(path).status_code == 404


@needs_db
def test_wrong_passwords_lock_the_door_for_both(both):
    app, *_ = both
    c = TestClient(app)
    codes = [c.post("/admin/api/auth/login", json={"email": e, "password": "no"}).status_code
             for e in (SKH[0], ACE[0], "x@y.zz", SKH[0], ACE[0], SKH[0])]
    assert codes == [401] * 5 + [429]


@needs_db
def test_without_an_ace_login_only_skh_opens(db, env, monkeypatch):
    monkeypatch.delenv("ACE_ADMIN_EMAIL")
    app = server.build_app(db)
    sign_in(app, SKH, "skh")
    for who in (ACE, ("", ACE[1])):
        assert TestClient(app).post("/admin/api/auth/login", json={"email": who[0], "password": who[1]}).status_code == 401


@needs_db
def test_the_same_owner_email_for_both_opens_skh_only(db, env, monkeypatch):
    monkeypatch.setenv("ACE_ADMIN_EMAIL", SKH[0])
    app = server.build_app(db)
    sign_in(app, SKH, "skh")
    assert TestClient(app).post("/admin/api/auth/login", json={"email": SKH[0], "password": ACE[1]}).status_code == 401


@needs_db
def test_a_problem_with_ace_does_not_stop_skh(db, env, monkeypatch):
    real = core.connect

    def connect(url=None, schema=None, files_dir=None, biz=None):
        if biz and biz.key == "ace":
            raise RuntimeError("broken")
        return real(url, schema, files_dir, biz)

    monkeypatch.setattr(core, "connect", connect)
    app = server.build_app(db)
    sign_in(app, SKH, "skh")
    assert TestClient(app).post("/admin/api/auth/login", json={"email": ACE[0], "password": ACE[1]}).status_code == 401


@needs_db
def test_a_database_set_up_for_ace_alone_is_refused_untouched(new_db, env):
    with psycopg.connect(new_db, autocommit=True) as c:
        c.execute("CREATE SCHEMA business_lock; CREATE TABLE business_lock.owner (id INT, business TEXT); "
                  "INSERT INTO business_lock.owner VALUES (1, 'ace')")
    with pytest.raises(RuntimeError, match="set up for ACE alone"):
        server.build_app(new_db)
    with psycopg.connect(new_db) as c:
        assert {r[0] for r in c.execute("SELECT schema_name FROM information_schema.schemata "
                                        "WHERE schema_name NOT LIKE 'pg_%'")} == {"business_lock", "public", "information_schema"}


@needs_db
def test_skh_own_website_details_sit_beside_the_ones_ace_pages_use(db, monkeypatch, tmp_path):
    c = core.connect(db, schema="settings_only", files_dir=tmp_path)
    c.execute('CREATE TABLE IF NOT EXISTS public."SiteSetting" (key TEXT PRIMARY KEY, value TEXT NOT NULL, "updatedAt" TIMESTAMP)')
    site_settings.save(c, {"phone": "020 1111 1111"})  # ACE's pages at /prestige
    monkeypatch.setenv("ACE_URL", "https://ace.example")
    now = site_settings.current(c)
    assert now["phone"] == "07398 984736" and now["email"] == "info@skhinc.co.uk" and now["instagram"] == ""
    site_settings.save(c, {"phone": "020 2222 2222"})
    assert site_settings.current(c)["phone"] == "020 2222 2222"
    monkeypatch.delenv("ACE_URL")  # and back again: ACE's are as they were
    assert site_settings.current(c)["phone"] == "020 1111 1111"
    c.close()


def test_businesses_never_share_a_section():
    names = [s for b in site.SEED for s in (b.admin_schema, b.site_schema)]
    assert len(set(names)) == len(names)
    assert replace(site.ACE).key == "ace"
