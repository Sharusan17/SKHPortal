"""Tests for car_photos.py. Run from apps/admin/api with: python -m pytest test_car_photos.py -q

The database tests need DEALER_TEST_DATABASE_URL (see test_investments.py); without it they skip.
"""
import io
import uuid
from datetime import date

import pytest
from fastapi import FastAPI
from PIL import Image

import car_photos as cp
import core
import users
from test_investments import _db_url


def _jpeg(w=3000, h=2000, colour="red", rotate_tag=None, fmt="JPEG", mode="RGB") -> bytes:
    img = Image.new(mode, (w, h), colour)
    buf = io.BytesIO()
    kw = {}
    if rotate_tag:
        exif = Image.Exif()
        exif[0x0112] = rotate_tag  # Orientation
        kw["exif"] = exif
    img.save(buf, fmt, **kw)
    return buf.getvalue()


def test_shrink_makes_two_jpegs_within_size():
    out = cp._shrink(_jpeg())
    for size, px in cp.SIZES.items():
        img = Image.open(io.BytesIO(out[size]))
        assert img.format == "JPEG" and max(img.size) == px
    assert len(out["thumb"]) < len(out["full"])


def test_shrink_turns_a_phone_photo_upright():
    out = cp._shrink(_jpeg(3000, 2000, rotate_tag=6))  # 6 = taken sideways
    w, h = Image.open(io.BytesIO(out["full"])).size
    assert h > w


def test_shrink_takes_png_with_transparency_and_refuses_junk():
    out = cp._shrink(_jpeg(500, 300, colour=(0, 0, 0, 0), fmt="PNG", mode="RGBA"))
    assert Image.open(io.BytesIO(out["full"])).getpixel((5, 5)) == (255, 255, 255)
    with pytest.raises(ValueError):
        cp._shrink(b"%PDF-1.4 not a photo")


def test_routes_and_who_can_use_them():
    app = FastAPI()

    def fake_db():
        yield None

    cp.register(app, fake_db)
    paths = {r.path for r in app.routes}
    for p in ("/api/cars/{car_id}/photos", "/api/photos/{photo_id}/{size}", "/api/photos/{photo_id}"):
        assert p in paths, p
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/cars/3/photos", perms) == ("allow", "")
    assert users.decide(user, "GET", "/api/photos/3/thumb", perms) == ("allow", "")
    assert users.decide(user, "POST", "/api/cars/3/photos", perms) == ("allow", "")
    assert users.decide(user, "PATCH", "/api/photos/3", perms) == ("allow", "")
    assert users.decide(user, "DELETE", "/api/photos/3", perms) == ("allow", "")


# ---------------------------------------------------------------- database

@pytest.fixture
def conn(tmp_path):
    schema = f"photos_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE')
    c.close()


def test_upload_main_label_delete(conn):
    car = core.add_car(conn, "AB12 CDE", "Audi RS Q8", purchase_date=date(2026, 11, 1), purchase_price="50000")
    a = cp.add(conn, car, "front.jpg", _jpeg())
    b = cp.add(conn, car, "back.jpg", _jpeg(colour="blue"), "Back")
    assert a["is_main"] and a["label"] == "Main" and not b["is_main"] and b["label"] == "Back"
    assert cp._path(conn, car, a["id"], "thumb").exists()
    assert conn.execute("SELECT COUNT(*) AS n FROM files WHERE path LIKE 'photos/%'").fetchone()["n"] == 4

    cp.update(conn, b["id"], {"main": True})
    assert [p["id"] for p in cp.list_photos(conn, car)][0] == b["id"]
    assert cp.main_photos(conn) == {car: b["id"]}
    assert next(c for c in core.car_overview(conn) if c["id"] == car)["photo_id"] == b["id"]

    with pytest.raises(ValueError):
        cp.update(conn, a["id"], {"label": "Roof box"})
    cp.delete(conn, b["id"])
    assert cp.main_photos(conn) == {car: a["id"]}  # the next one takes over
    assert not cp._path(conn, car, b["id"], "full").exists()
