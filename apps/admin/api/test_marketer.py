"""The marketer role: unsold cars by name and their photos, and nothing else. Also the photo order.

Run from apps/admin/api with: python -m pytest test_marketer.py -q (see test_investments.py for the database).
"""
import io
import re
import zipfile
from datetime import date
from pathlib import Path

import pytest
from PIL import Image

import car_photos as cp
import core
import server
import users
from test_car_photos import _jpeg, conn  # noqa: F401 (conn is a fixture)
from test_site_info import both, db, env, needs_db, sign_in  # noqa: F401 (fixtures)

MARKETER = {"role": "marketer", "email": "mo@x.test", "name": "Mo"}
OK = [("GET", "/api/photo-cars"), ("GET", "/api/cars/3/photos"), ("GET", "/api/photos/3/thumb"),
      ("GET", "/api/photos/3/full"), ("POST", "/api/cars/3/photos"), ("PUT", "/api/cars/3/photos/order"),
      ("PATCH", "/api/photos/3"), ("DELETE", "/api/photos/3"), ("POST", "/api/me/password"),
      ("POST", "/api/cars/3/photos/several"), ("POST", "/api/photos/3/turn"), ("GET", "/api/cars/3/photos.zip")]


@pytest.mark.parametrize("method, path", OK)
def test_photos_save_straight_away_whatever_users_may_do(method, path):
    assert users.decide(MARKETER, method, path, {k: False for k in users.PERMISSIONS}) == ("allow", "")


def test_every_other_route_is_refused():
    """Every route the admin has, not a list kept by hand, so a new one is refused too."""
    src = "\n".join(p.read_text(encoding="utf-8") for p in Path(server.__file__).parent.glob("*.py")
                    if not p.name.startswith("test_"))
    found = re.findall(r'@app\.(get|post|put|patch|delete)\("(/api/[^"]+)"', src)
    assert len(found) > 150
    allowed = set()
    for method, path in found:
        real = re.sub(r"\{size\}", "thumb", path)
        real = re.sub(r"\{[^}]+\}", "3", real)
        if users.decide(MARKETER, method.upper(), real, {k: True for k in users.PERMISSIONS})[0] != "deny":
            allowed.add((method.upper(), real))
    assert allowed == set(OK) - {("GET", "/api/photos/3/full")}


def test_users_order_goes_where_their_other_photo_changes_go():
    user, on = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "PUT", "/api/cars/3/photos/order", on) == users.decide(user, "PATCH", "/api/photos/3", on)
    assert users.decide(user, "PUT", "/api/cars/3/photos/order", {**on, "documents": False})[0] == "deny"
    assert users.decide(user, "GET", "/api/photo-cars", on)[0] == "deny"


def _car(conn, reg, name, **kw):
    return core.add_car(conn, reg, name, purchase_date=date(2026, 11, 1), purchase_price="50000", **kw)


def test_order_and_main(conn):  # noqa: F811
    car, other = _car(conn, "AB12 CDE", "Audi A3"), _car(conn, "AB13 CDE", "Audi A4")
    a, b, c = (cp.add(conn, car, f"{n}.jpg", _jpeg(90, 60))["id"] for n in "abc")
    x = cp.add(conn, other, "x.jpg", _jpeg(90, 60))["id"]
    ids = lambda: [p["id"] for p in cp.list_photos(conn, car)]  # noqa: E731
    cp.reorder(conn, car, [c, a, b])
    assert [p["label"] for p in cp.list_photos(conn, car)] == ["Other"] * 3  # a was called Main
    assert ids() == [c, a, b] and cp.main_photos(conn) == {car: c, other: x}
    cp.reorder(conn, car, [b, x, 999, b])  # another car's, a deleted one, a repeat; the rest keep their order
    assert ids() == [b, c, a] and cp.main_photos(conn) == {car: b, other: x}
    cp.delete(conn, b)
    assert ids() == [c, a] and cp.main_photos(conn)[car] == c
    for bad in (None, [], [x], ["1"], "12"):
        with pytest.raises(ValueError):
            cp.reorder(conn, car, bad)
    assert ids() == [c, a]


def test_cars_by_name_only(conn):  # noqa: F811
    one, two, three = _car(conn, "AB12 CDE", "Audi A3"), _car(conn, "AB13 CDE", "BMW X5"), _car(conn, "AB14 CDE", "bmw  x5")
    sold = _car(conn, "AB15 CDE", "Kia Ceed")
    conn.execute("UPDATE cars SET sale_date = '2026-11-20', sale_price = '1' WHERE id = ?", (sold,))
    p = cp.add(conn, one, "a.jpg", _jpeg(90, 60))["id"]
    assert cp.cars_to_photograph(conn) == [
        {"id": two, "name": "BMW X5", "photos": 0, "photo_id": None, "missing": 7, "website": None, "reg": "AB13 CDE"},
        {"id": three, "name": "bmw x5", "photos": 0, "photo_id": None, "missing": 7, "website": None, "reg": "AB14 CDE"},
        {"id": one, "name": "Audi A3", "photos": 1, "photo_id": p, "missing": 7, "website": None}]
    for shot in cp.SHOTS:  # nothing left to do: after the car that still needs some
        cp.add(conn, two, "s.jpg", _jpeg(90, 60), shot)
    conn.execute("INSERT INTO car_listings (car_id, slug, published) VALUES (?, 'bmw-x5-2', 1)", (two,))
    cars = cp.cars_to_photograph(conn)
    assert [c["id"] for c in cars] == [three, one, two]
    assert cars[2]["missing"] == 0 and cars[2]["website"].endswith("/stock/bmw-x5-2")


def test_several_at_once(conn):  # noqa: F811
    car, other = _car(conn, "AB12 CDE", "Audi A3"), _car(conn, "AB13 CDE", "Audi A4")
    a, b, c = (cp.add(conn, car, f"{n}.jpg", _jpeg(90, 60))["id"] for n in "abc")
    x = cp.add(conn, other, "x.jpg", _jpeg(90, 60))["id"]
    assert cp.several(conn, car, {"ids": [b, c, x, 999], "label": "Wheels"}) == "2 photos labelled Wheels."
    assert [p["label"] for p in cp.list_photos(conn, car)] == ["Main", "Wheels", "Wheels"]
    for bad in ({"ids": [b], "label": "Main"}, {"ids": [b]}, {"ids": [x], "delete": True}, {"delete": True}, {"ids": [b], "delete": "yes"}):
        with pytest.raises(ValueError):
            cp.several(conn, car, bad)
    assert cp.several(conn, car, {"ids": [a, b], "delete": True}) == "2 photos deleted."
    assert [p["id"] for p in cp.list_photos(conn, car)] == [c] and cp.main_photos(conn) == {car: c, other: x}


def test_turn_and_zip(conn):  # noqa: F811
    car = _car(conn, "AB12 CDE", 'Audi "A3" / Sport')
    img = Image.new("RGB", (90, 60), "red")
    img.paste("blue", (0, 0, 45, 60))  # blue on the left
    buf = io.BytesIO()
    img.save(buf, "PNG")
    a = cp.add(conn, car, "a.png", buf.getvalue())["id"]
    b = cp.add(conn, car, "b.jpg", _jpeg(90, 60), "Back")["id"]
    new = cp.turn(conn, a, "right")  # the left edge goes to the top
    assert new["id"] not in (a, b) and new["is_main"] and new["label"] == "Main"
    assert [p["id"] for p in cp.list_photos(conn, car)] == [new["id"], b] and cp.main_photos(conn) == {car: new["id"]}
    got = Image.open(cp._path(conn, car, new["id"], "full"))
    assert got.size == (60, 90) and got.getpixel((30, 10))[2] > 200 and got.getpixel((30, 80))[0] > 200
    assert not cp._path(conn, car, a, "full").exists()
    second = cp.turn(conn, b, "left")
    assert [p["id"] for p in cp.list_photos(conn, car)] == [new["id"], second["id"]] and not second["is_main"]
    with pytest.raises(ValueError):
        cp.turn(conn, second["id"], "over")
    name, data = cp.as_zip(conn, car)
    assert name == "Audi A3 Sport photos.zip"
    assert zipfile.ZipFile(io.BytesIO(data)).namelist() == ["01 Main.jpg", "02 Back.jpg"]
    with pytest.raises(LookupError):
        cp.as_zip(conn, _car(conn, "AB13 CDE", "No photos"))


def test_iphone_photos():
    heif = pytest.importorskip("pillow_heif")
    buf = io.BytesIO()
    heif.from_pillow(Image.new("RGB", (120, 80), "green")).save(buf)
    got = Image.open(io.BytesIO(cp._shrink(buf.getvalue())["full"]))
    assert got.format == "JPEG" and got.size == (120, 80)


@needs_db
def test_signed_in_as_a_marketer(both):  # noqa: F811
    app, skh, _, _ = both
    for reg in ("MK1 AAA", "MK2 AAA"):
        assert skh.post("/admin/api/cars", json={"reg": reg, "make_model": f"Car {reg}", "purchase_date": "2026-01-05",
                                                 "purchase_price": 5000}).status_code == 200
    person = {"first_name": "Mo", "email": "mo@test.local", "password": "mo-password", "role": "marketer"}
    assert skh.post("/admin/api/users", json=person).status_code == 200
    mo = sign_in(app, ("mo@test.local", "mo-password"), "skh")
    me = mo.get("/admin/api/auth/me").json()
    assert me["pages"] == ["photos"] and not {"flags", "permissions", "pending_requests"} & set(me)
    car = next(c for c in mo.get("/admin/api/photo-cars").json()["cars"] if c["name"] == "Car MK1 AAA")
    assert set(car) == {"id", "name", "photos", "photo_id", "missing", "website"}
    r = mo.post(f"/admin/api/cars/{car['id']}/photos", files=[("files", (f"{n}.jpg", _jpeg(90, 60), "image/jpeg")) for n in "ab"])
    assert r.status_code == 200, r.text
    a, b = (p["id"] for p in r.json()["photos"])
    r = mo.put(f"/admin/api/cars/{car['id']}/photos/order", json={"ids": [b, a]})
    assert r.status_code == 200 and [p["id"] for p in r.json()["photos"]] == [b, a]
    assert mo.get(f"/admin/api/photos/{b}/thumb").status_code == 200
    assert mo.delete(f"/admin/api/photos/{a}").status_code == 200
    assert not [x for x in skh.get("/admin/api/approvals").json() if x["user_email"] == "mo@test.local"]
    for path in ("cars", f"cars/{car['id']}", "stock", "business", "meta", "live", "home", "users", "people", "dealer/summary", "approvals"):
        assert mo.get(f"/admin/api/{path}").status_code == 403, path
    assert mo.patch(f"/admin/api/cars/{car['id']}", json={"make_model": "x"}).status_code == 403
    assert "mo@test.local" not in [p["email"] for p in skh.get("/admin/api/people").json()]
