"""Website listings: validation, who can use the routes, and publishing into the website's tables."""
from __future__ import annotations

import uuid
from datetime import date

import pytest
from fastapi import FastAPI

import car_photos as cp
import core
import listings as ls
import users
from test_car_photos import _jpeg
from test_investments import _db_url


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
    assert users.decide(user, "PATCH", "/api/dealer/listings/3", perms)[0] == "queue"
    assert users.decide(user, "POST", "/api/dealer/listings/3/publish", perms)[0] == "queue"


# ---------------------------------------------------------------- database

WEBSITE_SQL = """
CREATE TYPE "{s}"."VehicleStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');
CREATE TABLE "{s}"."Vehicle" (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL, body TEXT NOT NULL,
  fuel TEXT NOT NULL, gearbox TEXT NOT NULL, year INTEGER NOT NULL, mileage INTEGER NOT NULL,
  price INTEGER NOT NULL, monthly INTEGER NOT NULL, description TEXT,
  status "{s}"."VehicleStatus" NOT NULL DEFAULT 'AVAILABLE', featured BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE TABLE "{s}"."VehicleImage" (
  id TEXT PRIMARY KEY, "vehicleId" TEXT NOT NULL REFERENCES "{s}"."Vehicle"(id) ON DELETE CASCADE,
  url TEXT NOT NULL, alt TEXT, position INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now());
CREATE TABLE "{s}"."Reservation" (
  id TEXT PRIMARY KEY, ref TEXT, "vehicleId" TEXT NOT NULL REFERENCES "{s}"."Vehicle"(id) ON DELETE CASCADE);
"""


@pytest.fixture
def conn(tmp_path, monkeypatch):
    schema = f"listings_test_{uuid.uuid4().hex[:10]}"
    site = f"site_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    c.executescript(f'CREATE SCHEMA "{site}";' + WEBSITE_SQL.format(s=site))
    monkeypatch.setenv("WEBSITE_SCHEMA", site)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE; DROP SCHEMA "{site}" CASCADE')
    c.close()


FULL = {"title": "Audi RS Q8 Vorsprung", "brand": "Audi", "year": 2021, "mileage": 31000, "price": 79995,
        "body": "SUV", "fuel": "Petrol", "gearbox": "Automatic", "description": "One owner."}


def _site(conn, table):
    return conn.execute(f'SELECT * FROM "{ls.website_schema()}"."{table}"').fetchall()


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
    site = ls.website_schema()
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
