"""Cars displayed as sold: on the website, and invisible to everything that counts."""
from __future__ import annotations

from datetime import date

import pytest

import car_history
import car_photos as cp
import core
import dealer
import jobs
import listings as ls
import service_invoices
import sold_cars as sc
import users
from test_car_photos import _jpeg
from test_listings import FULL, _site
from test_listings import conn as site_conn  # noqa: F401 (a business with website tables)
from test_service_invoices import BIZ

CAR = {k: v for k, v in FULL.items() if k != "price"}


@pytest.fixture
def conn(site_conn):  # noqa: F811
    # the website columns the inbox reads, which test_listings' tables leave out
    site_conn.executescript(f'''ALTER TABLE "{site_conn.biz.site_schema}"."Reservation"
        ADD name TEXT, ADD phone TEXT, ADD email TEXT, ADD amount INTEGER, ADD "createdAt" TIMESTAMP(3) DEFAULT now()''')
    for m in (dealer, jobs, service_invoices, car_history, sc, sc):  # sc twice: safe on every start
        m.ensure(site_conn)
    return site_conn


def test_staff_may_use_it_and_photos_are_open():
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    for method, path in (("GET", ""), ("POST", ""), ("PATCH", "/3"), ("POST", "/3/show"), ("DELETE", "/3"), ("POST", "/3/photos")):
        assert users.decide(user, method, f"/api/dealer/sold-cars{path}", perms) == ("allow", ""), path
        if method != "GET":
            assert users.decide(user, method, f"/api/dealer/sold-cars{path}", {**perms, "dealer": False})[0] == "deny", path


def test_from_adding_to_deleting(conn):
    with pytest.raises(ValueError, match="title"):
        sc.save(conn, {"brand": "Audi"})
    c = sc.save(conn, {"title": "Audi RS Q8", "price": "79995", "features": ["sat_nav"]})
    assert "price" not in c and not c["showing"] and c["url"] is None and _site(conn, "Vehicle") == []
    with pytest.raises(ValueError, match="the make.*at least one photo"):
        sc.show(conn, c["id"])
    sc.save(conn, CAR, c["id"])
    sc.photo_add(conn, c["id"], "a.jpg", _jpeg())
    c = sc.show(conn, c["id"])
    assert c["showing"] and c["url"] == "/prestige/stock/2021-audi-rs-q8-vorsprung-sold-1"
    v = _site(conn, "Vehicle")
    assert len(v) == 1 and (v[0]["status"], v[0]["price"], v[0]["monthly"], v[0]["description"]) == ("SOLD", 0, 0, "One owner.")
    assert v[0]["features"] == ["sat_nav"] and v[0]["reg"] is None

    # Changes and photos go straight to the website; it can't be left with nothing to show.
    sc.photo_add(conn, c["id"], "b.jpg", _jpeg(colour="blue"))
    a, b = sc.get(conn, c["id"])["photos"]
    assert sc.photo_main(conn, b)["photos"] == [b, a]
    imgs = sorted(_site(conn, "VehicleImage"), key=lambda i: i["position"])
    assert [i["url"] for i in imgs] == [f"/admin/api/public/photos/sold/{n}/full" for n in (b, a)]
    with pytest.raises(ValueError, match="the make"):
        sc.save(conn, {"brand": ""}, c["id"])
    sc.save(conn, {"title": "Audi RS Q8 Black Edition"}, c["id"])
    assert _site(conn, "Vehicle")[0]["name"] == "Audi RS Q8 Black Edition"
    sc.photo_delete(conn, a)
    with pytest.raises(ValueError, match="at least one photo"):
        sc.photo_delete(conn, b)

    # The stock book's own tidy-up leaves it alone.
    ls.sweep(conn)
    assert len(_site(conn, "Vehicle")) == 1

    assert not sc.hide(conn, c["id"])["showing"] and _site(conn, "Vehicle") == []
    assert sc.show(conn, c["id"])["url"].endswith("-sold-1")  # the same address as before
    path = sc._path(conn, c["id"], b, "full")
    assert path.exists()
    sc.delete(conn, c["id"])
    assert _site(conn, "Vehicle") == [] and sc.all_cars(conn)["cars"] == [] and not path.exists()
    assert conn.execute("SELECT COUNT(*) AS n FROM files WHERE path LIKE 'sold-photos/%'").fetchone()["n"] == 0
    with pytest.raises(LookupError):
        sc.show(conn, c["id"])


def test_nothing_that_counts_ever_changes(conn):
    core.save_business(conn, BIZ)
    stock = core.add_car(conn, "AA11 AAA", "BMW M3", purchase_date=date(2026, 11, 1), purchase_price="40000")
    gone = core.add_car(conn, "BB22 BBB", "BMW X5", purchase_date=date(2026, 10, 5), purchase_price="30000")
    core.record_sale(conn, gone, date(2026, 11, 20), "34000")
    ls.publish(conn, stock, FULL)
    today = date(2026, 12, 3)
    skip = {"sold_cars", "sold_car_photos", "files"}
    tables = [r["t"] for r in conn.execute("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?",
                                           (conn.schema,)) if r["t"] not in skip]

    def everything():
        q = core.quarter_for(today, "MAR")
        return {
            "home": core.home_summary(conn, today=today), "return": core.calculate_return(conn, q),
            "stock book": core.car_overview(conn, today), "dealer home": dealer.dealer_summary(conn, None, today),
            "mots": dealer.mot_list(conn, 400, today), "jobs": jobs.job_board(conn, "all", today),
            "reminders": core.reminders(conn, today), "customers": dealer.customer_list(conn, today),
            "missing history": car_history.missing_cars(conn, today),
            "to photograph": cp.cars_to_photograph(conn), "website numbers": ls.stats(conn, today),
            "every table": {t: conn.execute(f'SELECT COUNT(*) AS n FROM "{t}"').fetchone()["n"] for t in tables},
        }

    before = everything()
    c = sc.save(conn, CAR)
    sc.photo_add(conn, c["id"], "a.jpg", _jpeg())
    sc.show(conn, c["id"])
    assert len(_site(conn, "Vehicle")) == 2
    after = everything()
    for k in before:
        assert after[k] == before[k], k
