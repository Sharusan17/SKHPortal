"""Website listings: validation, who can use the routes, and publishing into the website's tables."""
from __future__ import annotations

import re
import uuid
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi import FastAPI

import car_photos as cp
import core
import listings as ls
import users
from test_car_photos import _jpeg
from test_investments import _db_url


def test_make_of():
    names = ("LAND ROVER DISCOVERY SPORT", "Aston Martin DB9", "BMW 218i M Sport", "Landy Rover", "Kia", "")
    assert [ls.make_of(n) for n in names] == ["LAND ROVER", "Aston Martin", "BMW", "Landy", "Kia", ""]


def test_clean_and_slug():
    assert ls._clean({"price": "£24,995", "year": "2021", "body": "SUV", "featured": True}) == \
        {"price": 24995, "year": 2021, "body": "SUV", "featured": 1}
    with pytest.raises(ValueError):
        ls._clean({"body": "Tractor"})
    with pytest.raises(ValueError):
        ls._clean({"year": "1800"})
    with pytest.raises(ValueError):
        ls._clean({"price": "lots"})
    assert ls._slug("Audi RS Q8 4.0 TFSI", 2021, 7) == "2021-audi-rs-q8-4-0-tfsi-7"
    assert ls._clean({"features": ["sat_nav", "heated_seats", "sat_nav"], "show_reg": True}) == \
        {"features": '["heated_seats", "sat_nav"]', "show_reg": 1}
    with pytest.raises(ValueError, match="Unknown feature"):
        ls._clean({"features": ["jetpack"]})
    with pytest.raises(ValueError):
        ls._clean({"features": "sat_nav"})
    assert ls._plate("ab12cde") == "AB12 CDE" and ls._plate(" AB12 CDE ") == "AB12 CDE"
    assert ls._plate("A123 BCD") == "A123BCD" and ls._plate(None) == ""
    assert ls._features('["tow_bar", "nope", "sat_nav"]') == ["sat_nav", "tow_bar"] and ls._features(None) == []
    assert ls._missing({"title": "X", "brand": "", "year": 2020}) == \
        ["the make", "the mileage", "a price", "the body type", "the fuel", "the gearbox"]


def test_routes_and_who_can_use_them():
    app = FastAPI()

    def fake_db():
        yield None

    ls.register(app, fake_db)
    paths = {r.path for r in app.routes}
    for p in ("/api/dealer/listings/{car_id}", "/api/dealer/listings/{car_id}/publish",
              "/api/dealer/listings/{car_id}/unpublish", "/api/public/photos/{photo_id}/{size}"):
        assert p in paths, p
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/listings/3", perms) == ("allow", "")
    assert users.decide(user, "PATCH", "/api/dealer/listings/3", perms) == ("allow", "")
    assert users.decide(user, "POST", "/api/dealer/listings/3/publish", perms) == ("allow", "")


# ---------------------------------------------------------------- database

WEBSITE_SQL = """
CREATE TYPE "{s}"."VehicleStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');
CREATE TABLE "{s}"."Vehicle" (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL, body TEXT NOT NULL,
  fuel TEXT NOT NULL, gearbox TEXT NOT NULL, year INTEGER NOT NULL, mileage INTEGER NOT NULL,
  price INTEGER NOT NULL, monthly INTEGER NOT NULL, description TEXT,
  status "{s}"."VehicleStatus" NOT NULL DEFAULT 'AVAILABLE', featured BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP(3) NOT NULL,
  "wasPrice" INTEGER, views INTEGER NOT NULL DEFAULT 0, reg TEXT, features TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  packs JSONB NOT NULL DEFAULT '[]', "featureInfo" JSONB NOT NULL DEFAULT '{{}}', colour TEXT, "engineCc" INTEGER, mpg DOUBLE PRECISION, seats INTEGER);
CREATE TABLE "{s}"."VehicleImage" (
  id TEXT PRIMARY KEY, "vehicleId" TEXT NOT NULL REFERENCES "{s}"."Vehicle"(id) ON DELETE CASCADE,
  url TEXT NOT NULL, alt TEXT, position INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now());
CREATE TABLE "{s}"."Enquiry" (
  id TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '', phone TEXT, division TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new',
  "vehicleId" TEXT REFERENCES "{s}"."Vehicle"(id) ON DELETE SET NULL);
CREATE TABLE "{s}"."Reservation" (
  id TEXT PRIMARY KEY, ref TEXT, "vehicleId" TEXT NOT NULL REFERENCES "{s}"."Vehicle"(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending');
"""


@pytest.fixture
def conn(tmp_path, monkeypatch):
    schema = f"listings_test_{uuid.uuid4().hex[:10]}"
    site = f"site_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    c.executescript(f'CREATE SCHEMA "{site}";' + WEBSITE_SQL.format(s=site))
    monkeypatch.delenv("ACE_URL", raising=False)
    c.biz = replace(c.biz, site_schema=site)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE; DROP SCHEMA "{site}" CASCADE')
    c.close()


FULL = {"title": "Audi RS Q8 Vorsprung", "brand": "Audi", "year": 2021, "mileage": 31000, "price": 79995,
        "body": "SUV", "fuel": "Petrol", "gearbox": "Automatic", "description": "One owner."}


def _site(conn, table):
    return conn.execute(f'SELECT * FROM "{ls.website_schema(conn)}"."{table}"').fetchall()


def test_publish_sell_and_take_down(conn):
    car = core.add_car(conn, "AB12 CDE", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    cp.add(conn, car, "front.jpg", _jpeg())
    draft = ls.get(conn, car)
    assert draft["title"] == "Audi RS Q8" and draft["brand"] == "Audi" and not draft["published"]
    assert draft["website_ready"]

    with pytest.raises(ValueError, match="a price"):
        ls.publish(conn, car, {"price": None})
    out = ls.publish(conn, car, FULL)
    assert out["published"] and out["url"].startswith("/prestige/stock/2021-audi-rs-q8-vorsprung-")
    v = _site(conn, "Vehicle")
    assert len(v) == 1 and v[0]["status"] == "AVAILABLE" and v[0]["price"] == 79995
    imgs = _site(conn, "VehicleImage")
    assert len(imgs) == 1 and imgs[0]["url"].startswith("/admin/api/public/photos/")
    assert {c["id"]: c["on_website"] for c in core.car_overview(conn)}[car]

    # A new photo and a price change reach the website.
    cp.add(conn, car, "back.jpg", _jpeg(colour="blue"), "Back")
    ls.save(conn, car, {"price": 77995})
    assert _site(conn, "Vehicle")[0]["price"] == 77995 and len(_site(conn, "VehicleImage")) == 2

    # Sold in the stock book: the sweep marks it sold; undoing the sale puts it back.
    core.record_sale(conn, car, date(2026, 12, 1), "77995")
    ls.sweep(conn)
    assert _site(conn, "Vehicle")[0]["status"] == "SOLD"
    conn.execute("UPDATE cars SET sale_date = NULL, sale_price = NULL WHERE id = ?", (car,))
    ls.sweep(conn)
    assert _site(conn, "Vehicle")[0]["status"] == "AVAILABLE"

    ls.unpublish(conn, car)
    assert _site(conn, "Vehicle") == [] and not ls.get(conn, car)["published"]


def test_photo_order_reaches_the_website(conn):
    car = core.add_car(conn, "AB12 CDF", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    a, b, c = (cp.add(conn, car, f"{n}.jpg", _jpeg(90, 60))["id"] for n in "abc")
    ls.publish(conn, car, FULL)
    for order in ([c, a, b], [b, c, a]):
        cp.reorder(conn, car, order)
        ls.sweep(conn)
        imgs = sorted(_site(conn, "VehicleImage"), key=lambda i: i["position"])
        assert [i["url"] for i in imgs] == [ls.photo_url(conn, p) for p in order]


def test_main_packs_reach_the_website(conn):
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    assert ls.get(conn, car)["packs"] is None  # nobody has picked any yet
    ls.publish(conn, car, {**FULL, "packs": None})
    assert ls.get(conn, car)["packs"] is None and _site(conn, "Vehicle")[0]["packs"] == []
    want = [{"name": "M Sport", "includes": []}, {"name": "Parking pack", "includes": ["Rear view camera"]}]
    assert ls.save(conn, car, {"packs": want})["packs"] == want
    assert _site(conn, "Vehicle")[0]["packs"] == want
    assert ls.save(conn, car, {"price": "79000"})["packs"] == want  # saving something else leaves them
    assert ls.save(conn, car, {"packs": []})["packs"] == []  # taken off by the dealer, so not filled in again
    assert _site(conn, "Vehicle")[0]["packs"] == []


def test_feature_details_reach_the_website(conn):
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    assert ls.get(conn, car)["feature_info"] == {"top": [], "audio": "", "wheels": None}
    ls.publish(conn, car, {**FULL, "features": ["alloys", "dab", "premium_audio"],
                           "feature_info": {"top": ["dab", "alloys", "dab"], "audio": " Harman  Kardon ", "wheels": '19"'}})
    want = {"top": ["dab", "alloys"], "audio": "Harman Kardon", "wheels": 19}
    assert ls.get(conn, car)["feature_info"] == want == _site(conn, "Vehicle")[0]["featureInfo"]
    assert ls.save(conn, car, {"price": "79000"})["feature_info"] == want  # saving something else leaves them
    ls.save(conn, car, {"features": ["alloys"]})  # an unticked one isn't shown first any more
    assert _site(conn, "Vehicle")[0]["featureInfo"]["top"] == ["alloys"]


def test_the_saved_reg_checks_specs_reach_the_website(conn):
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    ls.publish(conn, car, {**FULL, "seats": "4"})
    site_info = lambda: _site(conn, "Vehicle")[0]["featureInfo"]  # noqa: E731
    assert "specs" not in site_info()
    core.save_vehicle_details(conn, car, {"variant": "35 TFSI", "doors": 5, "power_bhp": 148, "co2": 0, "mpg": 52.3, "seats": 5,
                                          "engine_cc": 1498, "keepers": 3, "road_tax": 195, "ulez": "yes",
                                          "warranty_until": "2028-01-01"})
    want = {"variant": "35 TFSI", "doors": 5, "power_bhp": 148, "mpg": 52.3, "engine_cc": 1498}
    ls.fill_specs(conn)  # as the admin starts
    assert site_info()["specs"] == want  # the advert's own seats win; keepers, tax, ULEZ and warranty stay here
    ls.sweep(conn)
    assert site_info()["specs"] == want
    ls.save(conn, car, {"fuel": "Electric"})
    assert site_info()["specs"] == {"variant": "35 TFSI", "doors": 5, "power_bhp": 148, "co2": 0}
    assert "specs" not in ls.get(conn, car)["feature_info"]


def test_feature_details_are_checked():
    for ok in ("19", "19 inch", "19-inch", 19, '19"'):
        assert ls._clean_info({"wheels": ok})["wheels"] == 19
    for bad in ({"wheels": "big"}, {"wheels": 90}, {"audio": "x" * 41}, {"top": "dab"}, {"top": list(ls.FEATURES)[:11]}, []):
        with pytest.raises(ValueError):
            ls._clean({"feature_info": bad})
    assert ls._clean_info({"top": ["nope", "dab"]})["top"] == ["dab"]


def test_the_website_knows_every_feature():
    """The tick-list and the website keep the same keys, names and order."""
    web = (Path(__file__).parents[2] / "web/shared/lib/features.tsx").read_text(encoding="utf-8")
    assert re.findall(r'\["(\w+)", "([^"]+)"\]', web) == list(ls.FEATURES.items())


def test_a_website_without_feature_details_still_gets_the_car(conn):
    conn.executescript(f'ALTER TABLE "{ls.website_schema(conn)}"."Vehicle" DROP COLUMN "featureInfo"')
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    ls.publish(conn, car, {**FULL, "features": ["dab"], "feature_info": {"top": ["dab"]}})
    assert _site(conn, "Vehicle")[0]["features"] == ["dab"]


def test_a_website_without_packs_still_gets_the_car(conn):
    conn.executescript(f'ALTER TABLE "{ls.website_schema(conn)}"."Vehicle" DROP COLUMN packs')
    ls.publish(conn, core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000"), {**FULL, "packs": [{"name": "M Sport", "includes": []}]})
    assert _site(conn, "Vehicle")[0]["name"] == FULL["title"]


def test_reg_and_features_reach_the_website(conn):
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    draft = ls.get(conn, car)
    assert draft["reg"] == "AB12 CDE" and draft["features"] == [] and not draft["show_reg"]
    assert any(g["group"] == "Tech" for g in draft["options"]["features"])
    ls.publish(conn, car, {**FULL, "features": ["sat_nav", "heated_seats"]})
    v = _site(conn, "Vehicle")[0]
    assert v["reg"] is None and v["features"] == ["heated_seats", "sat_nav"]  # reg stays private by default
    out = ls.save(conn, car, {"show_reg": True, "features": []})
    assert out["show_reg"] and out["features"] == []
    v = _site(conn, "Vehicle")[0]
    assert v["reg"] == "AB12 CDE" and v["features"] == []
    ls.save(conn, car, {"show_reg": False})
    assert _site(conn, "Vehicle")[0]["reg"] is None


def test_colour_engine_mpg_and_seats(conn):
    assert ls._clean({"mpg": "39.84", "seats": "5", "engine_cc": "1,984"}) == {"mpg": 39.8, "seats": 5, "engine_cc": 1984}
    for bad in ({"mpg": "lots"}, {"mpg": "nan"}, {"mpg": 0}, {"seats": 50}, {"engine_cc": "20000"}):
        with pytest.raises(ValueError):
            ls._clean(bad)
    car = core.add_car(conn, "ab12cde", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    conn.execute("UPDATE cars SET colour = 'BLACK', engine_cc = '3996' WHERE id = ?", (car,))
    draft = ls.get(conn, car)
    assert (draft["colour"], draft["engine_cc"], draft["mpg"], draft["seats"]) == ("Black", 3996, None, None)
    ls.publish(conn, car, {**FULL, "mpg": "22.6", "seats": 5})
    v = _site(conn, "Vehicle")[0]
    assert (v["colour"], v["engineCc"], v["mpg"], v["seats"]) == ("Black", 3996, 22.6, 5)
    out = ls.save(conn, car, {"colour": "", "engine_cc": "", "mpg": "", "seats": ""})  # emptied stays empty
    assert not out["colour"] and out["engine_cc"] is None and out["mpg"] is None and out["seats"] is None
    v = _site(conn, "Vehicle")[0]
    assert (v["colour"], v["engineCc"], v["mpg"], v["seats"]) == (None, None, None, None)


def test_sold_car_can_be_published_as_sold(conn):
    car = core.add_car(conn, "CC33 CCC", "Porsche 911", purchase_date=date(2026, 10, 1), purchase_price="60000")
    core.record_sale(conn, car, date(2026, 11, 20), "74995")
    assert ls.get(conn, car)["price"] == 74995  # starts from the sale price
    form = {k: v for k, v in FULL.items() if k != "price"}  # the price box starts at the sale price
    out = ls.publish(conn, car, {**form, "title": "Porsche 911 Carrera S", "brand": "Porsche"})
    assert out["published"] and out["sold"]
    v = _site(conn, "Vehicle")
    assert len(v) == 1 and v[0]["status"] == "SOLD" and v[0]["price"] == 74995


def test_reserved_car_stays_and_deleted_car_comes_off(conn):
    a = core.add_car(conn, "AA11 AAA", "BMW M3", purchase_date=date(2026, 11, 1), purchase_price="40000")
    b = core.add_car(conn, "BB22 BBB", "BMW X5", purchase_date=date(2026, 11, 1), purchase_price="30000")
    ls.publish(conn, a, {**FULL, "title": "BMW M3", "brand": "BMW"})
    ls.publish(conn, b, {**FULL, "title": "BMW X5", "brand": "BMW"})
    site = ls.website_schema(conn)
    va = conn.execute("SELECT vehicle_id FROM car_listings WHERE car_id = ?", (a,)).fetchone()["vehicle_id"]
    conn.execute(f'UPDATE "{site}"."Vehicle" SET status = \'RESERVED\' WHERE id = ?', (va,))
    conn.execute(f'INSERT INTO "{site}"."Reservation" (id, ref, "vehicleId") VALUES (?, ?, ?)', ("r1", "SKH-1", va))
    ls.save(conn, a, {"price": 41000})
    assert conn.execute(f'SELECT status FROM "{site}"."Vehicle" WHERE id = ?', (va,)).fetchone()["status"] == "RESERVED"

    ls.unpublish(conn, a)  # reserved: kept, marked sold
    assert conn.execute(f'SELECT status FROM "{site}"."Vehicle" WHERE id = ?', (va,)).fetchone()["status"] == "SOLD"

    core.save_cars(conn, [], shown_ids={b})  # deleted from the stock book
    ls.sweep(conn)
    assert [r["name"] for r in _site(conn, "Vehicle")] == ["BMW M3"]


def test_was_price_rules():
    assert ls._was_price(100, 90, None) == 100  # came down: the old price is crossed out
    assert ls._was_price(90, 85, 100) == 100  # down again: keep the highest price seen
    assert ls._was_price(90, 80, None) == 90
    assert ls._was_price(90, 90, 100) == 100  # unchanged: keeps it
    assert ls._was_price(90, 95, 100) is None  # raised: cleared
    assert ls._was_price(90, 100, 100) is None  # back up to the old price: cleared
    assert ls._was_price(None, 90, None) is None  # new car


def test_price_drop_sets_was_price(conn):
    car = core.add_car(conn, "DD44 DDD", "Ford Focus", purchase_date=date(2026, 11, 1), purchase_price="10000")
    ls.publish(conn, car, {**FULL, "title": "Ford Focus", "brand": "Ford", "price": 20000})

    def was():
        return _site(conn, "Vehicle")[0]["wasPrice"]

    assert was() is None
    ls.save(conn, car, {"price": 18000})
    assert was() == 20000
    ls.save(conn, car, {"price": 17000})
    assert was() == 20000
    ls.save(conn, car, {"price": 19000})  # raised above the current price: cleared
    assert was() is None


def test_publish_works_without_was_price_column(conn):
    conn.execute(f'ALTER TABLE "{ls.website_schema(conn)}"."Vehicle" DROP COLUMN "wasPrice"')
    car = core.add_car(conn, "EF55 EEE", "Kia Ceed", purchase_date=date(2026, 11, 1), purchase_price="9000")
    ls.publish(conn, car, {**FULL, "title": "Kia Ceed", "brand": "Kia", "price": 12000})
    ls.save(conn, car, {"price": 11000})
    assert _site(conn, "Vehicle")[0]["price"] == 11000


def test_stats_and_by_vehicle(conn):
    car = core.add_car(conn, "EE55 EEE", "Kia Sportage", purchase_date=date.today() - timedelta(days=75),
                       purchase_price="15000")
    ls.publish(conn, car, {**FULL, "title": "Kia Sportage", "brand": "Kia", "price": 18000})
    vid = conn.execute("SELECT vehicle_id FROM car_listings WHERE car_id = ?", (car,)).fetchone()["vehicle_id"]
    site = ls.website_schema(conn)
    conn.execute(f'UPDATE "{site}"."Vehicle" SET views = 42 WHERE id = ?', (vid,))
    conn.execute(f'INSERT INTO "{site}"."Enquiry" (id, "vehicleId") VALUES (?, ?)', ("e1", vid))
    conn.execute(f'INSERT INTO "{site}"."Reservation" (id, ref, "vehicleId") VALUES (?, ?, ?)', ("r1", "SKH-9", vid))

    out = ls.stats(conn)
    assert out["ready"] is True
    s = out["cars"][car]
    assert s == {"views": 42, "enquiries": 1, "reservations": 1, "status": "AVAILABLE",
                 "url": s["url"], "days_in_stock": 75, "stale": True}
    assert s["url"].startswith("/prestige/stock/")

    assert ls.by_vehicle(conn, vid)["car_id"] == car
    with pytest.raises(LookupError):
        ls.by_vehicle(conn, "no-such-vehicle")


def test_stats_route_is_not_read_as_a_car_id():
    app = FastAPI()

    def fake_db():
        yield None

    ls.register(app, fake_db)
    paths = [r.path for r in app.routes]
    assert paths.index("/api/dealer/listings/stats") < paths.index("/api/dealer/listings/{car_id}")
    assert "/api/dealer/listings/by-vehicle/{vehicle_id}" in paths
