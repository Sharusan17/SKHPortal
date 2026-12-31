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
    for method, path in (("GET", ""), ("POST", ""), ("PATCH", "/3"), ("POST", "/3/show"), ("DELETE", "/3"), ("POST", "/3/photos"),
                         ("PUT", "/3/photos/order"), ("PATCH", "/photos/3"), ("PATCH", "/3/listing"), ("POST", "/3/listing/publish")):
        assert users.decide(user, method, f"/api/dealer/sold-cars{path}", perms) == ("allow", ""), path
        if method != "GET":
            assert users.decide(user, method, f"/api/dealer/sold-cars{path}", {**perms, "dealer": False})[0] == "deny", path


def test_from_adding_to_deleting(conn):
    with pytest.raises(ValueError, match="make and model"):
        sc.save(conn, {"brand": "Audi"})
    c = sc.save(conn, {"title": "Audi RS Q8", "price": "79995", "features": ["sat_nav"]})
    assert "price" not in c and not c["showing"] and c["url"] is None and _site(conn, "Vehicle") == []
    with pytest.raises(ValueError, match="the make"):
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


def _counts(conn):
    skip = {"files", "sold_cars", "sold_car_photos"}
    names = [r["t"] for r in conn.execute("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?",
                                          (conn.schema,)) if r["t"] not in skip]
    return {t: conn.execute(f'SELECT COUNT(*) AS n FROM "{t}"').fetchone()["n"] for t in names}


def test_swapping_a_stock_car(conn):
    core.save_business(conn, BIZ)
    before, home = _counts(conn), core.home_summary(conn, today=date(2026, 12, 3))
    car = core.add_car(conn, "AA11 AAA", "Audi RS Q8", core.STANDARD, date(2026, 11, 1), "60000", "10000")
    a, b, c = (cp.add(conn, car, f"{n}.jpg", _jpeg(colour=n))["id"] for n in ("red", "blue", "green"))
    core.add_car_document(conn, car, "Purchase invoice", "bill.pdf", b"%PDF-1.4 bill")
    ls.publish(conn, car, FULL)

    d = sc.from_car(conn, car)
    assert d["why_not"] == [] and d["photos"] == [a, b, c] and "price" not in d
    assert (d["title"], d["mileage"], d["features"]) == (FULL["title"], ls.get(conn, car)["mileage"], ls.get(conn, car)["features"])
    new = sc.copy_from(conn, {**d, "photos": [c, a, 999], "from_car": car})
    assert not new["showing"] and len(new["photos"]) == 2
    assert sc._path(conn, new["id"], new["photos"][0], "full").read_bytes() == cp._path(conn, car, c, "full").read_bytes()
    assert len(_site(conn, "Vehicle")) == 1 and core._car(conn, car)  # nothing has moved yet

    # Something missing: nothing changes at all.
    empty = sc.copy_from(conn, {"title": "No details", "from_car": car, "photos": []})
    with pytest.raises(ValueError, match="the body type"):
        sc.swap(conn, car, empty["id"])
    assert core._car(conn, car) and _site(conn, "Vehicle")[0]["status"] == "AVAILABLE"
    sc.delete(conn, empty["id"])

    assert sc.swap(conn, car, new["id"])["showing"]
    v = _site(conn, "Vehicle")
    assert len(v) == 1 and (v[0]["status"], v[0]["price"], v[0]["reg"]) == ("SOLD", 0, None)
    assert core._car(conn, car) is None and _counts(conn) == before
    assert core.home_summary(conn, today=date(2026, 12, 3)) == home  # as if it had never been bought
    kept = [r["path"] for r in conn.execute("SELECT path FROM files")]
    assert len(kept) == 4 and all(p.startswith("sold-photos/") for p in kept)
    with pytest.raises(LookupError):
        sc.from_car(conn, car)


def test_a_car_that_counts_elsewhere_stays_in_stock(conn):
    core.save_business(conn, BIZ)

    def refused(words, setup, reg):
        car = core.add_car(conn, reg, "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="60000")
        cp.add(conn, car, "a.jpg", _jpeg())
        ls.publish(conn, car, FULL)
        setup(car)
        new = sc.copy_from(conn, {**CAR, "from_car": car, "photos": sc.from_car(conn, car)["photos"]})
        with pytest.raises(ValueError, match=words):
            sc.swap(conn, car, new["id"])
        assert core._car(conn, car) and not sc.get(conn, new["id"])["showing"]
        assert sc.why_not(conn, car)

    def bank(car):
        conn.execute("INSERT INTO transactions (row_hash, date, amount, car_id) VALUES ('x', '2026-11-02', '-50.00', ?)", (car,))

    def reserved(car):
        vid = conn.execute("SELECT vehicle_id FROM car_listings WHERE car_id = ?", (car,)).fetchone()["vehicle_id"]
        conn.execute(f'INSERT INTO "{conn.biz.site_schema}"."Reservation" (id, ref, name, email, "vehicleId") VALUES (?, ?, ?, ?, ?)', ("r1", "SKH-1", "Sam", "sam@test.local", vid))

    now = "2026-12-01T09:00:00"
    refused("recorded as sold", lambda c: core.record_sale(conn, c, date(2026, 11, 20), "70000"), "AA11 AAA")
    refused("bank payment", bank, "BB22 BBB")
    refused("jobs on it", lambda c: conn.execute("INSERT INTO dealer_jobs (car_id, title, kind, created_at, updated_at) "
                                                 "VALUES (?, 'Valet', 'other', ?, ?)", (c, now, now)), "CC33 CCC")
    refused("reserved", lambda c: conn.execute("INSERT INTO dealer_leads (car_id, status, created_at, updated_at) "
                                                  "VALUES (?, 'reserved', ?, ?)", (c, now, now)), "DD44 DDD")
    refused("part exchange", lambda c: conn.execute("UPDATE cars SET px_for = 1 WHERE id = ?", (c,)), "EE55 EEE")
    refused("reserved", reserved, "FF66 FFF")
    refused("filed with HMRC", lambda c: conn.execute("INSERT INTO filings VALUES ('2026-10-01', '2026-12-31', '2026-12-31', '{}')"), "GG77 GGG")


def _reserve(conn, car, status="pending"):
    vid = ls._row(conn, car)["vehicle_id"]
    conn.execute(f'INSERT INTO "{conn.biz.site_schema}"."Reservation" (id, ref, name, email, status, "vehicleId") '
                 "VALUES ('r1', 'SKH-1', 'Sam', 'sam@test.local', ?, ?)", (status, vid))


def test_an_old_reservation_does_not_hold_the_car(conn):
    car = core.add_car(conn, "AA11 AAA", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="60000")
    cp.add(conn, car, "a.jpg", _jpeg())
    ls.publish(conn, car, FULL)
    _reserve(conn, car)
    assert sc.why_not(conn, car) == ["Someone has it reserved."]
    conn.execute(f'UPDATE "{conn.biz.site_schema}"."Reservation" SET status = \'cancelled\'')
    assert sc.why_not(conn, car) == []
    new = sc.copy_from(conn, {**CAR, "from_car": car, "photos": sc.from_car(conn, car)["photos"]})
    assert sc.swap(conn, car, new["id"])["showing"]
    assert [v["status"] for v in _site(conn, "Vehicle")] == ["SOLD"]  # once, not twice
    lead = conn.execute("SELECT name, email, status FROM dealer_leads").fetchall()
    assert [tuple(dict(x).values()) for x in lead] == [("Sam", "sam@test.local", "lost")]


def test_any_car_can_show_as_sold_and_stay_in_stock(conn):
    core.save_business(conn, BIZ)
    today = date(2026, 12, 3)
    car = core.add_car(conn, "AA11 AAA", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="60000")
    cp.add(conn, car, "a.jpg", _jpeg())
    ls.publish(conn, car, FULL)
    now = "2026-12-01T09:00:00"
    conn.execute("INSERT INTO dealer_jobs (car_id, title, kind, created_at, updated_at) VALUES (?, 'Valet', 'other', ?, ?)", (car, now, now))
    conn.execute("INSERT INTO transactions (row_hash, date, amount, car_id) VALUES ('x', '2026-11-02', '-50.00', ?)", (car,))
    _reserve(conn, car)
    jobs.keep_web_leads(conn)
    assert len(sc.why_not(conn, car)) == 3

    def books():
        cars = [{k: v for k, v in c.items() if k != "show_sold"} for c in core.car_overview(conn, today)]
        return _counts(conn), core.home_summary(conn, today=today), core.calculate_return(conn, core.quarter_for(today, "MAR")), cars

    before, web = books(), _site(conn, "Vehicle")[0]
    d = ls.show_as_sold(conn, car, True, {**CAR, "title": "Audi RS Q8, sold", "price": 1})
    assert d["show_sold"] and d["published"] and not d["sold"] and d["price"] == FULL["price"]  # its price is kept for later
    v = _site(conn, "Vehicle")
    assert len(v) == 1 and (v[0]["id"], v[0]["status"], v[0]["name"]) == (web["id"], "SOLD", "Audi RS Q8, sold")
    assert books() == before
    assert core.car_overview(conn, today)[0]["show_sold"] is True
    ls.save(conn, car, {"mileage": 32000})  # still sold after a later change to the listing
    assert _site(conn, "Vehicle")[0]["status"] == "SOLD"

    ls.show_as_sold(conn, car, False)
    assert _site(conn, "Vehicle")[0]["status"] == "RESERVED"  # as it was: someone still has it reserved
    assert not core.car_overview(conn, today)[0]["show_sold"]


def test_showing_as_sold_a_car_that_was_never_on_the_website(conn):
    car = core.add_car(conn, "AA11 AAA", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="60000")
    with pytest.raises(ValueError, match="the body type"):
        ls.show_as_sold(conn, car, True, {"title": "Audi RS Q8"})
    assert not _site(conn, "Vehicle")
    assert ls.show_as_sold(conn, car, True, CAR)["published"]  # no price needed
    assert [(v["status"], v["price"]) for v in _site(conn, "Vehicle")] == [("SOLD", 0)]
    out = ls.show_as_sold(conn, car, False)
    assert not out["published"] and not out["show_sold"] and not _site(conn, "Vehicle")  # no price, so never for sale at nothing
    ls.publish(conn, car, FULL)
    assert [(v["status"], v["price"]) for v in _site(conn, "Vehicle")] == [("AVAILABLE", FULL["price"])]
    ls.show_as_sold(conn, car, True, CAR)
    ls.unpublish(conn, car)
    ls.publish(conn, car)  # taken off, then put on again: for sale
    assert _site(conn, "Vehicle")[0]["status"] == "AVAILABLE"


def test_taking_a_car_out_of_stock_needs_the_stock_permission():
    perms = {k: True for k in users.PERMISSIONS}
    path = "/api/cars/3/display-as-sold/9"
    assert users.decide({"role": "user"}, "POST", path, perms) == ("allow", "")
    assert users.decide({"role": "user"}, "POST", path, {**perms, "stock": False})[0] == "deny"
    assert users.decide({"role": "marketer"}, "POST", path, perms)[0] == "deny"
    for p in (perms, {**perms, "stock": False}):  # showing it as sold is the same right as putting it on the website
        for role in ("user", "marketer"):
            assert users.decide({"role": role}, "POST", "/api/dealer/listings/3/show-as-sold", p)[0] == \
                users.decide({"role": role}, "POST", "/api/dealer/listings/3/publish", p)[0]


def test_feature_details(conn):
    c = sc.save(conn, {**CAR, "features": ["alloys", "dab"], "feature_info": {"top": ["dab"], "wheels": "19"}})
    want = {"top": ["dab"], "audio": "", "wheels": 19}
    assert c["feature_info"] == want
    sc.photo_add(conn, c["id"], "a.jpg", _jpeg())
    sc.show(conn, c["id"])
    assert _site(conn, "Vehicle")[0]["featureInfo"] == want
    # From a stock car: they come over with the features.
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    ls.save(conn, car, {"features": ["alloys", "dab"], "feature_info": want})
    d = sc.from_car(conn, car)
    assert sc.copy_from(conn, {**CAR, "features": d["features"], "feature_info": d["feature_info"], "from_car": car, "photos": []})["feature_info"] == want


def test_main_packs(conn):
    want = [{"name": "M Sport", "includes": []}, {"name": "Technology pack", "includes": ["Head-up display"]}]
    c = sc.save(conn, CAR)
    assert c["packs"] is None  # nobody has picked any yet
    sc.photo_add(conn, c["id"], "a.jpg", _jpeg())
    sc.show(conn, c["id"])
    assert _site(conn, "Vehicle")[0]["packs"] == []
    assert sc.save(conn, {"packs": want}, c["id"])["packs"] == want
    assert _site(conn, "Vehicle")[0]["packs"] == want
    assert sc.save(conn, {"mileage": 40000}, c["id"])["packs"] == want  # saving something else leaves them
    assert sc.save(conn, {"packs": []}, c["id"])["packs"] == [] and _site(conn, "Vehicle")[0]["packs"] == []

    # From a stock car: its packs come over, and showing it as sold where it is saves them on it.
    car = core.add_car(conn, "AA11 AAA", "BMW 320d", purchase_date=date(2026, 11, 1), purchase_price="9000")
    assert sc.from_car(conn, car)["packs"] is None
    ls.save(conn, car, {"packs": want})
    d = sc.from_car(conn, car)
    assert d["packs"] == want and d["trim"] == ""
    assert sc.copy_from(conn, {**CAR, "packs": d["packs"], "from_car": car, "photos": []})["packs"] == want
    ls.show_as_sold(conn, car, True, {**CAR, "packs": want[:1]})
    assert [v["packs"] for v in _site(conn, "Vehicle") if v["name"] == CAR["title"]] == [[], want[:1]]


def test_packs_are_added_to_a_table_made_before_them(conn):
    conn.executescript("ALTER TABLE sold_cars DROP COLUMN packs;")
    sc.ensure(conn)
    assert sc.save(conn, {"title": "Audi", "packs": []})["packs"] == []


def test_the_website_tab_is_a_stock_cars_without_prices(conn):
    stock = ls.get(conn, core.add_car(conn, "AA11 AAA", "BMW M3", purchase_date=date(2026, 11, 1), purchase_price="40000"))
    c = sc.save(conn, {"title": "Audi RS Q8", "reg": "ab12cde"})
    d = sc.listing(conn, c["id"])
    assert set(stock) - set(d) == {"car_id", "saved", "slug", "price", "monthly"}
    assert d["options"] == stock["options"] and d["sold"] and not d["published"] and d["reg"] == "AB12 CDE"
    assert not d["featured"] and not d["show_reg"] and d["stat"] is None

    sc.save(conn, {**CAR, "featured": True}, c["id"])
    sc.show(conn, c["id"])  # with no photo, as a stock car can: the website shows the logo
    v = _site(conn, "Vehicle")[0]
    assert v["featured"] is True and v["reg"] is None  # the reg is only shown when it's switched on
    sc.save(conn, {"show_reg": True, "featured": False}, c["id"])
    v = _site(conn, "Vehicle")[0]
    assert v["featured"] is False and v["reg"] == "AB12 CDE"
    d = sc.listing(conn, c["id"])
    assert d["published"] and d["published_at"] and d["stat"]["status"] == "SOLD"
    with pytest.raises(ValueError, match="too long"):
        sc.save(conn, {"reg": "ABCDEFGHIJKLM"}, c["id"])


def test_the_photos_tab_does_what_a_stock_cars_does(conn):
    c = sc.save(conn, CAR)["id"]
    sc.show(conn, c)
    a, b, d = (sc.photo_add(conn, c, f"{n}.jpg", _jpeg(colour=n)) for n in ("red", "blue", "green"))
    look = lambda: [(p["id"], p["label"], p["is_main"]) for p in sc.list_photos(conn, c)]  # noqa: E731
    assert look() == [(a, "Main", True), (b, "Other", False), (d, "Other", False)]
    sc.photo_order(conn, c, [d, 999, a])  # one that's gone is skipped, one left out goes last
    assert look() == [(d, "Other", True), (a, "Other", False), (b, "Other", False)]
    sc.photo_update(conn, b, {"label": "Main"})
    assert look() == [(b, "Main", True), (d, "Other", False), (a, "Other", False)]
    assert sc.photo_several(conn, c, {"ids": [a, d], "label": "Interior"}) == "2 photos labelled Interior."
    imgs = sorted(_site(conn, "VehicleImage"), key=lambda i: i["position"])
    assert [i["alt"].split(" - ")[1] for i in imgs] == ["Main", "Interior", "Interior"]
    new = sc.photo_turn(conn, b, "left")
    assert new["is_main"] and new["label"] == "Main" and new["id"] != b and not sc._path(conn, c, b, "full").exists()
    name, data = sc.photo_zip(conn, c)
    assert name.endswith("photos.zip") and data[:2] == b"PK"
    last = sc.photo_add(conn, c, "e.jpg", _jpeg(), "Main")  # a new one added as the main photo
    assert look()[0] == (last, "Main", True) and look()[1][1] == "Other"
    assert sc.photo_several(conn, c, {"ids": [i for i, *_ in look()], "delete": True}) == "4 photos deleted."
    assert look() == [] and _site(conn, "VehicleImage") == []
    for bad in ({"ids": []}, {"ids": [a], "label": "Front"}):
        with pytest.raises(ValueError):
            sc.photo_several(conn, c, bad)


def test_cars_from_before_the_page_keep_their_photos(conn):
    conn.executescript("ALTER TABLE sold_car_photos DROP COLUMN label; ALTER TABLE sold_cars DROP COLUMN reg, DROP COLUMN featured;")
    c = conn.execute("INSERT INTO sold_cars (title, showing, created_at, updated_at) VALUES ('Audi', 0, 'x', 'x')").lastrowid
    a, b = (conn.execute("INSERT INTO sold_car_photos (sold_car_id, position) VALUES (?, ?)", (c, n)).lastrowid for n in (1, 2))
    sc.ensure(conn)
    assert [(p["id"], p["label"]) for p in sc.list_photos(conn, c)] == [(a, "Main"), (b, "Other")]
    assert sc.listing(conn, c)["reg"] == "" and not sc.listing(conn, c)["featured"]
