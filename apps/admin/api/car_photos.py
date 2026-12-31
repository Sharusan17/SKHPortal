"""Car photos: the main picture and the rest (front, back, sides, interior...).

Each upload is turned the right way up and saved twice as JPEG: a big copy (up to 1600 px on the
long side) and a thumbnail (up to 400 px), so a phone photo of several MB ends up a few hundred KB.
Like car documents, the files live in the database's files table (they outlive deploys) with a
working copy under the data folder. One photo per car is the main one; the first upload is.
A marketer sees only these routes and photo-cars (see users._MARKETER), and saves straight away.

Routes: list and view sit under /api/cars and /api/photos (users may see them); upload, change and
delete are in the "documents" area for users, like car documents.
"""
from __future__ import annotations

import io
import re
import zipfile
from collections import Counter
from datetime import datetime
from pathlib import Path

from fastapi import Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response

import core

LABELS = ["Main", "Front", "Back", "Left side", "Right side", "Interior", "Dashboard", "Engine", "Wheels",
          "Damage", "Other"]
SHOTS = ["Front", "Back", "Left side", "Right side", "Interior", "Dashboard", "Wheels"]  # every car should have these
MAX_PER_CAR = 40
MAX_BYTES = 25 * 1024 * 1024
SIZES = {"full": 1600, "thumb": 400}

# The car_photos table is made with the rest of the schema in core.py (the stock board reads it).


def photos_dir(conn) -> Path:
    return conn.files_dir / "photos"


def _path(conn, car_id: int, photo_id: int, size: str) -> Path:
    return photos_dir(conn) / str(car_id) / f"{photo_id}_{size}.jpg"


def _shrink(data: bytes) -> dict[str, bytes]:
    """The photo as JPEG at each size, turned upright from the camera's EXIF."""
    from PIL import Image, ImageOps
    try:  # iPhone photos (HEIC)
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass

    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:  # anything PIL can't read (PDFs, videos...)
        raise ValueError("That isn't a photo we can read. Use an iPhone photo, JPG, PNG or WebP.") from None
    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "L"):
        bg = Image.new("RGB", img.size, "white")
        bg.paste(img, mask=img.convert("RGBA").split()[-1])
        img = bg
    out = {}
    for size, px in SIZES.items():
        copy = img.copy()
        copy.thumbnail((px, px), Image.LANCZOS)
        buf = io.BytesIO()
        copy.convert("RGB").save(buf, "JPEG", quality=85 if size == "full" else 78, optimize=True, progressive=True)
        out[size] = buf.getvalue()
    return out


def _row(r) -> dict:
    return {"id": r["id"], "car_id": r["car_id"], "label": r["label"], "is_main": bool(r["is_main"]),
            "position": r["position"], "filename": r["filename"] or "", "uploaded_at": r["uploaded_at"]}


def list_photos(conn, car_id: int) -> list[dict]:
    return [_row(r) for r in conn.execute(
        "SELECT * FROM car_photos WHERE car_id = ? ORDER BY is_main DESC, position, id", (car_id,))]


def main_photos(conn) -> dict[int, int]:
    """car id -> its main photo's id, for the stock board and list."""
    return {r["car_id"]: r["id"] for r in conn.execute("SELECT car_id, id FROM car_photos WHERE is_main = 1")}


def cars_to_photograph(conn) -> list[dict]:
    """The unsold cars for the marketer's page, the ones needing photos first: a name, its photos and its
    page on the website, nothing else about the car. The reg is only to tell apart cars that share a name."""
    import listings  # here, not at the top: listings reads this module
    pages = {r["car_id"]: listings.page_url(conn, r["slug"])
             for r in conn.execute("SELECT car_id, slug FROM car_listings WHERE published = 1")}
    have: dict[int, set] = {}
    for r in conn.execute("SELECT DISTINCT car_id, label FROM car_photos"):
        have.setdefault(r["car_id"], set()).add(r["label"])
    rows = conn.execute(
        "SELECT c.id, c.reg, c.make_model, COUNT(p.id) AS photos, MAX(CASE WHEN p.is_main = 1 THEN p.id END) AS photo_id "
        "FROM cars c LEFT JOIN car_photos p ON p.car_id = c.id WHERE COALESCE(c.sale_date, '') = '' "
        "GROUP BY c.id, c.reg, c.make_model").fetchall()
    names = [" ".join((r["make_model"] or "").split()) or "Car with no name" for r in rows]
    seen = Counter(n.lower() for n in names)
    out = [{"id": r["id"], "name": n, "photos": r["photos"], "photo_id": r["photo_id"],
            "missing": sum(s not in have.get(r["id"], ()) for s in SHOTS), "website": pages.get(r["id"]),
            **({"reg": r["reg"] or ""} if seen[n.lower()] > 1 else {})} for r, n in zip(rows, names)]
    return sorted(out, key=lambda c: (c["photos"] > 0, c["missing"] == 0, c["name"].lower(), c.get("reg", ""), c["id"]))


def _get(conn, photo_id: int) -> dict:
    r = conn.execute("SELECT * FROM car_photos WHERE id = ?", (photo_id,)).fetchone()
    if not r:
        raise LookupError("That photo isn't there any more.")
    return _row(r)


def _store(conn, car_id: int, photo_id: int, sized: dict[str, bytes]) -> None:
    for size, blob in sized.items():
        target = _path(conn, car_id, photo_id, size)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(blob)
        core.store_file(conn, target)


def add(conn, car_id: int, filename: str, data: bytes, label: str | None = None) -> dict:
    if not conn.execute("SELECT 1 FROM cars WHERE id = ?", (car_id,)).fetchone():
        raise LookupError("Car not found.")
    if len(data) > MAX_BYTES:
        raise ValueError(f"{filename}: photos can be up to 25 MB.")
    have = conn.execute("SELECT COUNT(*) AS n, MAX(position) AS p FROM car_photos WHERE car_id = ?",
                        (car_id,)).fetchone()
    if have["n"] >= MAX_PER_CAR:
        raise ValueError(f"Up to {MAX_PER_CAR} photos a car.")
    sized = _shrink(data)
    first = have["n"] == 0
    label = label if label in LABELS else ("Main" if first else "Other")
    with conn:
        cur = conn.execute("INSERT INTO car_photos (car_id, label, is_main, position, filename, uploaded_at) "
                           "VALUES (?, ?, ?, ?, ?, ?)",
                           (car_id, label, 1 if first else 0, (have["p"] or 0) + 1,
                            Path(filename or "photo").name[:120], datetime.now().isoformat(timespec="seconds")))
    pid = cur.lastrowid
    _store(conn, car_id, pid, sized)
    if label == "Main" and not first:
        set_main(conn, pid)
    return _get(conn, pid)


def _unlabel_old_main(conn, car_id: int) -> None:
    """Only the main photo is called Main: the one that was goes back to Other."""
    conn.execute("UPDATE car_photos SET label = 'Other' WHERE car_id = ? AND is_main = 0 AND label = 'Main'", (car_id,))


def set_main(conn, photo_id: int) -> dict:
    p = _get(conn, photo_id)
    with conn:
        conn.execute("UPDATE car_photos SET is_main = 0 WHERE car_id = ?", (p["car_id"],))
        conn.execute("UPDATE car_photos SET is_main = 1 WHERE id = ?", (photo_id,))
        _unlabel_old_main(conn, p["car_id"])
    return _get(conn, photo_id)


def update(conn, photo_id: int, data: dict) -> dict:
    p = _get(conn, photo_id)
    if "label" in data:
        label = data.get("label")
        if label not in LABELS:
            raise ValueError("Pick a label from the list.")
        with conn:
            conn.execute("UPDATE car_photos SET label = ? WHERE id = ?", (label, photo_id))
    if data.get("main") or data.get("label") == "Main":
        set_main(conn, photo_id)
    return _get(conn, p["id"])


def reorder(conn, car_id: int, ids: list) -> list[dict]:
    """Put the car's photos in this order; the first becomes the main one. A photo deleted since is
    skipped and one added since goes at the end, so an order approved later still works."""
    have = [p["id"] for p in list_photos(conn, car_id)]
    if not isinstance(ids, list):
        raise ValueError("Send the photos in the order you want.")
    wanted = [i for i in dict.fromkeys(i for i in ids if type(i) is int) if i in have]
    if not wanted:
        raise ValueError("Those photos aren't there any more.")
    with conn:
        for n, pid in enumerate(wanted + [i for i in have if i not in wanted], start=1):
            conn.execute("UPDATE car_photos SET position = ?, is_main = ? WHERE id = ?", (n, 1 if n == 1 else 0, pid))
        _unlabel_old_main(conn, car_id)
    return list_photos(conn, car_id)


def several(conn, car_id: int, data: dict) -> str:
    """Label or delete several of a car's photos at once. Ones that have gone since are skipped."""
    have = {p["id"] for p in list_photos(conn, car_id)}
    ids = data.get("ids")
    ids = [i for i in dict.fromkeys(ids if isinstance(ids, list) else []) if type(i) is int and i in have]
    if not ids:
        raise ValueError("Those photos aren't there any more.")
    count = f"{len(ids)} photo{'s' if len(ids) != 1 else ''}"
    if data.get("delete") is True:
        for i in ids:
            delete(conn, i)
        return f"{count} deleted."
    label = data.get("label")
    if label not in LABELS or label == "Main":  # only one photo can be the main one
        raise ValueError("Pick a label from the list.")
    with conn:
        for i in ids:
            conn.execute("UPDATE car_photos SET label = ? WHERE id = ?", (label, i))
    return f"{count} labelled {label}."


def turned(path: Path, way: str) -> dict[str, bytes]:
    """The photo a quarter turn left or right, at each size."""
    from PIL import Image

    if way not in ("left", "right"):
        raise ValueError("Turn it left or right.")
    with Image.open(path) as img:
        img = img.transpose(Image.Transpose.ROTATE_90 if way == "left" else Image.Transpose.ROTATE_270)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=95)
    return _shrink(buf.getvalue())


def turn(conn, photo_id: int, way: str) -> dict:
    """Turn a photo a quarter left or right. It's saved as a new photo in the old one's place, so nobody
    (the website included) keeps showing the copy their browser remembers."""
    p = _get(conn, photo_id)
    path = _path(conn, p["car_id"], photo_id, "full")
    if not path.exists():
        raise LookupError("Photo file missing.")
    sized = turned(path, way)
    with conn:
        pid = conn.execute("INSERT INTO car_photos (car_id, label, is_main, position, filename, uploaded_at) "
                           "VALUES (?, ?, 0, ?, ?, ?)", (p["car_id"], p["label"], p["position"], p["filename"],
                                                         p["uploaded_at"])).lastrowid
    _store(conn, p["car_id"], pid, sized)
    with conn:
        conn.execute("UPDATE car_photos SET is_main = 0 WHERE id = ?", (photo_id,))
        conn.execute("UPDATE car_photos SET is_main = ? WHERE id = ?", (1 if p["is_main"] else 0, pid))
    delete(conn, photo_id)
    return _get(conn, pid)


def as_zip(conn, car_id: int) -> tuple[str, bytes]:
    """All of a car's photos at full size, numbered in their order: (file name, zip)."""
    car = conn.execute("SELECT make_model FROM cars WHERE id = ?", (car_id,)).fetchone()
    if not car:
        raise LookupError("Car not found.")
    return zipped(car["make_model"], [(_path(conn, car_id, p["id"], "full"), p["label"]) for p in list_photos(conn, car_id)])


def zipped(car_name: str | None, photos: list[tuple[Path, str]]) -> tuple[str, bytes]:
    """The photos (file, label) numbered in their order: (file name, zip)."""
    buf, n = io.BytesIO(), 0
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:  # JPEGs don't shrink any further
        for path, label in photos:
            if path.exists():
                n += 1
                z.write(path, f"{n:02d} {label}.jpg")
    if not n:
        raise LookupError("This car has no photos yet.")
    name = re.sub(r"[^A-Za-z0-9]+", " ", car_name or "").strip()[:80] or "Car"
    return f"{name} photos.zip", buf.getvalue()


def delete(conn, photo_id: int) -> None:
    p = _get(conn, photo_id)
    for size in SIZES:
        core.drop_file(conn, _path(conn, p["car_id"], photo_id, size))
    with conn:
        conn.execute("DELETE FROM car_photos WHERE id = ?", (photo_id,))
        if p["is_main"]:  # the next photo becomes the main one
            nxt = conn.execute("SELECT id FROM car_photos WHERE car_id = ? ORDER BY position, id LIMIT 1",
                               (p["car_id"],)).fetchone()
            if nxt:
                conn.execute("UPDATE car_photos SET is_main = 1 WHERE id = ?", (nxt["id"],))


def register(app, db) -> None:
    def fail(e: Exception):
        raise HTTPException(404 if isinstance(e, LookupError) else 400, str(e)) from None

    @app.get("/api/cars/{car_id}/photos")
    def get_photos(car_id: int, conn=Depends(db)):
        return {"photos": list_photos(conn, car_id), "labels": LABELS, "shots": SHOTS}

    @app.post("/api/cars/{car_id}/photos")
    def post_photos(car_id: int, files: list[UploadFile] = File(...), label: str = Form(""), conn=Depends(db)):
        added = []
        try:
            for f in files:
                added.append(add(conn, car_id, f.filename or "photo", f.file.read(MAX_BYTES + 1), label or None))
        except (ValueError, LookupError) as e:
            if not added:
                fail(e)
            return {"photos": added, "message": f"Added {len(added)} photo(s); stopped at one: {e}"}
        return {"photos": added, "message": f"Added {len(added)} photo{'s' if len(added) != 1 else ''}."}

    @app.post("/api/cars/{car_id}/photos/several")
    def post_several(car_id: int, body: dict, conn=Depends(db)):
        try:
            return {"message": several(conn, car_id, body)}
        except ValueError as e:
            fail(e)

    @app.get("/api/cars/{car_id}/photos.zip")
    def get_zip(car_id: int, conn=Depends(db)):
        try:
            name, data = as_zip(conn, car_id)
        except LookupError as e:
            fail(e)
        return Response(data, media_type="application/zip",
                        headers={"Content-Disposition": f'attachment; filename="{name}"'})

    @app.post("/api/photos/{photo_id}/turn")
    def post_turn(photo_id: int, body: dict, conn=Depends(db)):
        try:
            return {**turn(conn, photo_id, body.get("way")), "message": "Photo turned."}
        except (ValueError, LookupError) as e:
            fail(e)

    @app.get("/api/photo-cars")
    def photo_cars(conn=Depends(db)):
        return {"cars": cars_to_photograph(conn)}

    @app.put("/api/cars/{car_id}/photos/order")
    def put_order(car_id: int, body: dict, conn=Depends(db)):
        try:
            return {"photos": reorder(conn, car_id, body.get("ids")), "message": "Photo order saved."}
        except ValueError as e:
            fail(e)

    @app.get("/api/photos/{photo_id}/{size}")
    def get_photo(photo_id: int, size: str, conn=Depends(db)):
        if size not in SIZES:
            raise HTTPException(404, "No such size.")
        try:
            p = _get(conn, photo_id)
        except LookupError as e:
            fail(e)
        path = _path(conn, p["car_id"], photo_id, size)
        if not path.exists():
            raise HTTPException(404, "Photo file missing.")
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})

    @app.patch("/api/photos/{photo_id}")
    def patch_photo(photo_id: int, body: dict, conn=Depends(db)):
        try:
            p = update(conn, photo_id, body)
        except (ValueError, LookupError) as e:
            fail(e)
        return {**p, "message": "Main photo set." if p["is_main"] and (body.get("main") or body.get("label") == "Main")
                else f"Labelled {p['label']}."}

    @app.delete("/api/photos/{photo_id}")
    def delete_photo(photo_id: int, conn=Depends(db)):
        try:
            delete(conn, photo_id)
        except LookupError as e:
            fail(e)
        return {"ok": True, "message": "Photo deleted."}
