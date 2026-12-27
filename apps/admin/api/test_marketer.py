"""The marketer role: unsold cars by name and their photos, and nothing else. Also the photo order.

Run from apps/admin/api with: python -m pytest test_marketer.py -q (see test_investments.py for the database).
"""
import re
from datetime import date
from pathlib import Path

import pytest

import car_photos as cp
import core
import server
import users
from test_car_photos import _jpeg, conn  # noqa: F401 (conn is a fixture)
from test_site_info import both, db, env, needs_db, sign_in  # noqa: F401 (fixtures)

MARKETER = {"role": "marketer", "email": "mo@x.test", "name": "Mo"}
OK = [("GET", "/api/photo-cars"), ("GET", "/api/cars/3/photos"), ("GET", "/api/photos/3/thumb"),
      ("GET", "/api/photos/3/full"), ("POST", "/api/cars/3/photos"), ("PUT", "/api/cars/3/photos/order"),
      ("PATCH", "/api/photos/3"), ("DELETE", "/api/photos/3"), ("POST", "/api/me/password")]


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
        {"id": one, "name": "Audi A3", "photos": 1, "photo_id": p},
        {"id": two, "name": "BMW X5", "photos": 0, "photo_id": None, "reg": "AB13 CDE"},
        {"id": three, "name": "bmw x5", "photos": 0, "photo_id": None, "reg": "AB14 CDE"}]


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
    assert set(car) == {"id", "name", "photos", "photo_id"}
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
